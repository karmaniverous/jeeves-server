/**
 * Resolves the credentials a request carries, by kind (Decision 8): identities (session cookie, machine insider key, insider-seed insider key; the MCP key and a grant's access token in `bearer.ts`) verified as identities, share credentials (path, expiring and deep keys) verified against a content path, and the machine seed of the key-exchange route (the webhook route's event keys are in `eventKeys.ts`). Pure apart from reading the request.
 *
 * @packageDocumentation
 */

import {
  getUrlKey,
  type IdentityKind,
  type Permission,
  type ResourceId,
} from '@karmaniverous/jeeves-server-core';
import type { FastifyRequest } from 'fastify';

import { Unauthorized } from '../api/errors.js';
import type {
  NormalizedScopes,
  ResolvedKey,
  RuntimeConfig,
} from '../config/types.js';
import { timingSafeEqual } from '../util/crypto.js';
import { verifyGrantFileLink } from './grantLinks.js';
import {
  type AuthQuery,
  extractDeepParams,
  resolveInsiderKeyAuth,
  resolveKeyAuth,
  resolveSessionAuth,
} from './resolve.js';
import { type ScopeList, scopeListOf } from './scopeAccess.js';

/**
 * Kinds of identity credential (`mcpKey`: an insider's bearer MCP key;
 * `grant`: a grant's access token), from core's `identityKindSchema`.
 */
export type { IdentityKind };

/** Who is calling: a verified identity credential. */
export interface Identity {
  /** The credential that identified the caller. */
  kind: IdentityKind;
  /** Insider email (sessions, insider-seed and MCP keys) or machine key name. */
  name: string;
  /** Insider email; absent for machine keys. */
  email?: string;
  /** The seed the identity signs with (an MCP key: the login seed). */
  seed: string;
  /**
   * The scope objects that must all pass: empty when unrestricted. An MCP
   * key's or a grant's are its insider's (Decision 214).
   */
  scopes: ScopeList;
  /** Age of the insider's key (sessions only). */
  keyAge?: string | null;
  /**
   * The resource a bearer credential is for (an MCP key or a grant's access
   * token: `mcp`); absent for every other identity.
   */
  resource?: ResourceId;
  /**
   * The permission level of a bearer credential (Decision 141): a grant's
   * level; an MCP key holds all three (Decision 134).
   */
  permission?: Permission;
  /** The grant a `grant` identity acts through. */
  grantId?: string;
}

/** A share credential verified for a content path. */
export interface ShareGrant {
  /** The signer's seed. */
  seed: string;
  /** The signer's scopes. */
  scopes: NormalizedScopes | null;
  /** The (ancestor) path a path key matched. */
  matchedPath: string | null;
  /** The deep-share parameters of a deep key. */
  deepShareParams?: { d: string; dirs: string; s: string };
}

/**
 * The identity a request carries: its session, else a machine insider key
 * in `k`, else (only when `loginSeedKey`) an insider-seed insider key.
 * Verified as identities, never against a path.
 *
 * @param config - Runtime config.
 * @param request - The request (cookies).
 * @param query - The raw query.
 * @param loginSeedKey - Whether insider-seed insider keys count.
 * @returns The identity, or undefined.
 */
export function resolveIdentity(
  config: RuntimeConfig,
  request: FastifyRequest,
  query: AuthQuery,
  loginSeedKey: boolean,
): Identity | undefined {
  const session = resolveSessionAuth(config, request);
  if (session.valid && session.seed && session.email)
    return {
      kind: 'session',
      name: session.email,
      email: session.email,
      seed: session.seed,
      scopes: scopeListOf(session.scopes),
      keyAge: session.keyAge ?? null,
    };

  const key = getUrlKey(query);
  const identity = key ? insiderKeyIdentity(config, key) : undefined;
  return identity?.kind === 'loginSeedKey' && !loginSeedKey
    ? undefined
    : identity;
}

/**
 * The identity an insider key belongs to: a machine key's, else an
 * insider-seed one.
 *
 * @param config - Runtime config.
 * @param key - The key.
 * @returns The identity, or undefined when nobody has that key.
 */
function insiderKeyIdentity(
  config: RuntimeConfig,
  key: string,
): Identity | undefined {
  const result = resolveInsiderKeyAuth(config, key);
  if (!result.valid || !result.seed) return undefined;
  const { seed } = result;
  const scopes = scopeListOf(result.scopes);
  return result.email === undefined
    ? { kind: 'machineKey', name: result.keyName ?? '', seed, scopes }
    : {
        kind: 'loginSeedKey',
        name: result.email,
        email: result.email,
        seed,
        scopes,
      };
}

/**
 * The identity of a machine key sent as a bearer token, which only the
 * jeeves-tools download takes (spec 3.22 Design 4: npm can keep a key out
 * of the address in no other way).
 *
 * @param config - Runtime config.
 * @param token - The bearer token: the machine key's insider key, never
 *   its seed.
 * @returns The identity, or undefined for any other token.
 */
export function resolveMachineBearer(
  config: RuntimeConfig,
  token: string,
): Identity | undefined {
  const identity = insiderKeyIdentity(config, token);
  return identity?.kind === 'machineKey' ? identity : undefined;
}

/**
 * The share credential in the query, verified for `contentPath`: a path,
 * expiring or deep key signed by a machine key or an insider, within the
 * signer's scopes; on the raw route also a download link, one minted through
 * a grant while that still counts (`grantLinks.ts`).
 *
 * @param config - Runtime config.
 * @param contentPath - The decoded content path.
 * @param query - The raw query.
 * @param fileLinks - Whether download links count: on the raw route only.
 * @returns The grant, or undefined.
 */
export function verifyShareCredential(
  config: RuntimeConfig,
  contentPath: string,
  query: AuthQuery,
  fileLinks: boolean,
): ShareGrant | undefined {
  const deepShareParams = extractDeepParams(query);
  const result = resolveKeyAuth(
    config,
    contentPath,
    getUrlKey(query),
    query.exp,
    deepShareParams,
    fileLinks,
  );
  if (!result.valid || result.mode !== 'outsider' || !result.seed)
    return deepShareParams || !fileLinks
      ? undefined
      : verifyGrantFileLink(config, contentPath, query);
  return {
    seed: result.seed,
    scopes: result.scopes ?? null,
    matchedPath: result.matchedPath ?? null,
    ...(deepShareParams ? { deepShareParams } : {}),
  };
}

/**
 * The machine key whose raw seed is the `X-API-Key` header.
 *
 * @param config - Runtime config.
 * @param provided - The header.
 * @returns The key.
 * @throws `SERVER_UNAUTHORIZED` (401) when the header is missing or matches
 *   no key.
 */
export function machineSeedFor(
  config: RuntimeConfig,
  provided: string | string[] | undefined,
): ResolvedKey {
  if (typeof provided !== 'string' || !provided)
    throw new Unauthorized('X-API-Key header required');
  const matched = config.resolvedKeys.find((rk) =>
    timingSafeEqual(provided, rk.seed),
  );
  if (!matched) throw new Unauthorized('Invalid API key');
  return matched;
}
