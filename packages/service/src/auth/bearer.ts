/**
 * The bearer credential (Decisions 33, 38, 59, 71; spec 3.19 §5.3): reads `Authorization: Bearer` and resolves it, in order, as an insider's MCP key (kind `mcpKey`, resource `mcp`, all three permission levels) or as a grant's access token (kind `grant`, its resource and level): the token's SHA-256 is in the access-token table, it is for the resource asked for, it hasn't expired, its grant still exists and isn't idle-expired, its insider still exists, and it was issued after the server's and the insider's `sessionsValidFrom`. Either is the insider's email, the insider's login seed for signing, and the insider's scopes followed by the MCP fence. Machine keys and insider keys are never bearer credentials. Reads the running authorization server's tables; pure apart from them and the fence's file system lookups.
 *
 * @packageDocumentation
 */

import {
  computeMcpKey,
  type Grant,
  type ResourceId,
} from '@karmaniverous/jeeves-server-core';

import type { ResolvedInsider, RuntimeConfig } from '../config/types.js';
import {
  grantInsider,
  grantRefusal,
} from '../services/authorizationServer/grantLife.js';
import { activeAuthorizationServer } from '../services/authorizationServer/runtime.js';
import { timingSafeEqual } from '../util/crypto.js';
import type { Identity } from './credentials.js';
import { mcpFence } from './mcpFence.js';
import { scopeListOf } from './scopeAccess.js';

/** `Authorization` with the `Bearer` scheme (any case), and its token. */
const BEARER_HEADER = /^bearer(?:\s+|$)(.*)$/is;

/**
 * Which resource a bearer must be for: one resource, `'any'` on an entry
 * that only reports who is calling (a public entry), or undefined on an
 * entry of no resource (no access token is for it; an MCP key still
 * resolves, for the entry to refuse it by name).
 */
export type BearerResource = ResourceId | 'any';

/**
 * The token of an `Authorization: Bearer` header. Another scheme (a
 * proxy's Basic auth) is no bearer credential.
 *
 * @param header - The `Authorization` header.
 * @returns The token (empty when the header has none), or undefined when
 *   there is no bearer header.
 */
export function bearerToken(
  header: string | string[] | undefined,
): string | undefined {
  if (typeof header !== 'string') return undefined;
  const match = BEARER_HEADER.exec(header.trim());
  return match ? match[1].trim() : undefined;
}

/**
 * The identity of a bearer token: an insider's MCP key, else a live access
 * token for `resource` (spec §5.3).
 *
 * @param config - Runtime config.
 * @param token - The bearer token.
 * @param resource - The resource the route belongs to.
 * @param now - The time now (ms; tests).
 * @returns The identity, or undefined when the token is neither.
 */
export function resolveBearerIdentity(
  config: RuntimeConfig,
  token: string,
  resource: BearerResource | undefined,
  now: number = Date.now(),
): Identity | undefined {
  const insider = config.resolvedInsiders.find(
    (ri) =>
      ri.mcpSeed !== undefined &&
      timingSafeEqual(token, computeMcpKey(ri.mcpSeed)),
  );
  if (insider) return mcpKeyIdentityOf(config, insider);
  return accessTokenIdentity(config, token, resource, now);
}

/**
 * The identity of a grant's access token, with every check of spec §5.3.
 *
 * @param config - Runtime config.
 * @param token - The bearer token.
 * @param resource - The resource the route belongs to.
 * @param now - The time now (ms).
 * @returns The identity, or undefined.
 */
function accessTokenIdentity(
  config: RuntimeConfig,
  token: string,
  resource: BearerResource | undefined,
  now: number,
): Identity | undefined {
  const as = activeAuthorizationServer(config);
  const record = as?.tokens.lookup(token);
  if (!as || !record) return undefined;
  if (resource !== 'any' && record.resource !== resource) return undefined;
  if (now >= record.expiresAt) return undefined;
  const grant = as.store.get(record.grantId);
  if (!grant) return undefined;
  if (
    grantRefusal(config, as.settings.grantIdleDays, grant, now, record.issuedAt)
  )
    return undefined;
  const insider = grantInsider(config, grant);
  return insider && mcpKeyIdentityOf(config, insider, grant);
}

/**
 * An insider acting through its MCP key (an MCP key, or an upload link it
 * signed), or through a grant: its email, its login seed to sign with, and
 * its scopes followed by the MCP fence, as they stand now. An MCP key holds
 * every level of the `mcp` resource (Decision 134); a grant, its own
 * resource and level.
 *
 * @param config - Runtime config.
 * @param insider - The insider.
 * @param grant - The grant, for a grant's access token.
 * @returns The identity, or undefined when the insider has no login seed.
 */
export function mcpKeyIdentityOf(
  config: RuntimeConfig,
  insider: ResolvedInsider,
  grant?: Grant,
): Identity | undefined {
  if (!insider.seed) return undefined;
  return {
    kind: grant ? 'grant' : 'mcpKey',
    name: insider.email,
    email: insider.email,
    seed: insider.seed,
    scopes: [...scopeListOf(insider.scopes), ...mcpFence(config)],
    resource: grant?.resource ?? 'mcp',
    permission: grant?.permission ?? 'destructive',
    ...(grant ? { grantId: grant.id } : {}),
  };
}
