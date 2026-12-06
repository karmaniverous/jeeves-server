/**
 * Upload links (#359; Decisions 97, 105, 113): a key that lets one `fileUpload` request, with no other credential, write one browse path as spelt, until it expires. It is signed with a seed derived from the issuer's own for this purpose alone, over the path, the expiry, the mode (create or replace) and, for replace, the expected hash, so a link opens no other path, mode or version. The issuer's seed decides what ends the link: an MCP key signs with the insider's MCP seed (Rotate MCP key and "Revoke all sessions" end it), a machine key with its own, a browser session with the insider's login seed (Rotate share key and "Revoke all sessions"). When the link is used it resolves to its issuer as that identity stands now: its current scopes, and for an MCP key the MCP fence, are checked again by the access hook. Pure apart from the fence's file system lookups.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';

import {
  getUrlKey,
  type UploadLinkMode,
} from '@karmaniverous/jeeves-server-core';

import type { RuntimeConfig } from '../config/types.js';
import { timingSafeEqual } from '../util/crypto.js';
import type { Identity } from './credentials.js';
import { deriveSeed } from './derivedSeed.js';
import { mcpFence } from './mcpFence.js';
import type { AuthQuery } from './resolve.js';
import { scopeListOf } from './scopeAccess.js';

/** The label the upload-link seed is derived under. */
const UPLOAD_LINK_SEED_LABEL = 'jeeves-server:upload-link';

/** What an upload link permits. */
export interface UploadLinkTerms {
  /** Browse path (leading `/` optional), as spelt. */
  path: string;
  /** Expiry (Unix ms, as a string). */
  exp: string;
  /** Create a new file, or replace the existing one. */
  mode: UploadLinkMode;
  /** For replace: the lowercase hash of the version it replaces. */
  sha256?: string;
}

/** The query of an upload: credentials plus the replace fields. */
export type UploadQuery = AuthQuery & {
  replace?: string;
  expectedSha256?: string;
};

/**
 * The key of an upload link.
 *
 * @param seed - The issuer's seed (an MCP seed, a machine key's seed or an
 *   insider's login seed).
 * @param terms - What the link permits.
 * @returns A 32-character hex key.
 */
export function computeUploadLinkKey(
  seed: string,
  terms: UploadLinkTerms,
): string {
  const exact = terms.path.replace(/^\/+|\/+$/g, '');
  return crypto
    .createHmac('sha256', deriveSeed(seed, UPLOAD_LINK_SEED_LABEL))
    .update(`${exact}|${terms.exp}|${terms.mode}|${terms.sha256 ?? ''}`)
    .digest('hex')
    .substring(0, 32);
}

/**
 * The query string of an upload link (after `?`).
 *
 * @param key - Its key.
 * @param terms - What it permits.
 * @returns `k`, `exp`, and for replace `replace=1` and `expectedSha256`.
 */
export function uploadLinkQuery(key: string, terms: UploadLinkTerms): string {
  const replace =
    terms.mode === 'replace'
      ? `&replace=1&expectedSha256=${terms.sha256 ?? ''}`
      : '';
  return `k=${key}&exp=${terms.exp}${replace}`;
}

/**
 * The terms a request claims: its path, expiry, mode and hash. Null when
 * the query names no live expiry (digits only, as every key's).
 *
 * @param contentPath - The decoded content path.
 * @param query - The raw query.
 * @returns The terms, or null.
 */
function claimedTerms(
  contentPath: string,
  query: UploadQuery,
): UploadLinkTerms | null {
  const { exp } = query;
  if (exp === undefined || !/^\d+$/.test(exp) || Number(exp) < Date.now())
    return null;
  if (query.replace === undefined)
    return { path: contentPath, exp, mode: 'create' };
  if (query.replace !== '1' || query.expectedSha256 === undefined) return null;
  return {
    path: contentPath,
    exp,
    mode: 'replace',
    sha256: query.expectedSha256.toLowerCase(),
  };
}

/**
 * The identity an upload link resolves to: its issuer, with the scopes it
 * holds now. Machine keys first, then each insider's MCP seed (the insider
 * as an MCP key: its scopes and the MCP fence), then its login seed (the
 * insider, as a key signed with that seed).
 *
 * @param config - Runtime config.
 * @param contentPath - The decoded content path.
 * @param query - The raw query.
 * @returns The identity, or undefined when the query holds no live upload
 *   link for this path, mode and hash.
 */
export function resolveUploadLinkIdentity(
  config: RuntimeConfig,
  contentPath: string,
  query: UploadQuery,
): Identity | undefined {
  const key = getUrlKey(query);
  const terms = key ? claimedTerms(contentPath, query) : null;
  if (!key || !terms) return undefined;
  const signs = (seed: string) =>
    timingSafeEqual(key, computeUploadLinkKey(seed, terms));

  const machine = config.resolvedKeys.find((rk) => signs(rk.seed));
  if (machine)
    return {
      kind: 'machineKey',
      name: machine.name,
      seed: machine.seed,
      scopes: scopeListOf(machine.scopes),
    };
  for (const ri of config.resolvedInsiders) {
    if (!ri.seed) continue;
    const insider = { name: ri.email, email: ri.email, seed: ri.seed };
    if (ri.mcpSeed !== undefined && signs(ri.mcpSeed))
      return {
        kind: 'mcpKey',
        ...insider,
        scopes: [...scopeListOf(ri.scopes), ...mcpFence(config)],
      };
    if (signs(ri.seed))
      return {
        kind: 'loginSeedKey',
        ...insider,
        scopes: scopeListOf(ri.scopes),
      };
  }
  return undefined;
}

/**
 * The seed an identity signs its upload links with: an MCP key's is the
 * insider's MCP seed (Decision 105); every other identity's its own.
 *
 * @param config - Runtime config.
 * @param identity - The issuer.
 * @returns The seed, or undefined when an MCP key's insider has none.
 */
export function uploadLinkSeedOf(
  config: RuntimeConfig,
  identity: Identity,
): string | undefined {
  if (identity.kind !== 'mcpKey') return identity.seed;
  return config.resolvedInsiders.find((ri) => ri.email === identity.email)
    ?.mcpSeed;
}
