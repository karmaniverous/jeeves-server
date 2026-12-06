/**
 * The bearer credential (Decisions 33, 38, 59, 71): reads `Authorization: Bearer` and resolves an insider's MCP key to an identity of kind `mcpKey`: the insider's email, the insider's login seed for signing, and the insider's scopes followed by the MCP fence. Machine keys and insider keys are never bearer credentials. Pure apart from the fence's file system lookups.
 *
 * @packageDocumentation
 */

import { computeMcpKey } from '@karmaniverous/jeeves-server-core';

import type { ResolvedInsider, RuntimeConfig } from '../config/types.js';
import { timingSafeEqual } from '../util/crypto.js';
import type { Identity } from './credentials.js';
import { mcpFence } from './mcpFence.js';
import { scopeListOf } from './scopeAccess.js';

/** `Authorization` with the `Bearer` scheme (any case), and its token. */
const BEARER_HEADER = /^bearer(?:\s+|$)(.*)$/is;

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
 * The identity of an MCP key: the insider whose MCP seed derives it, with
 * the insider's login seed and the insider's scopes plus the MCP fence.
 *
 * @param config - Runtime config.
 * @param token - The bearer token.
 * @returns The identity, or undefined when the token is no insider's MCP
 *   key (or that insider has no login seed to sign with).
 */
export function resolveMcpKeyIdentity(
  config: RuntimeConfig,
  token: string,
): Identity | undefined {
  const insider = config.resolvedInsiders.find(
    (ri) =>
      ri.mcpSeed !== undefined &&
      timingSafeEqual(token, computeMcpKey(ri.mcpSeed)),
  );
  return insider ? mcpKeyIdentityOf(config, insider) : undefined;
}

/**
 * An insider acting through its MCP key (an MCP key, or an upload link it
 * signed): its email, its login seed to sign with, and its scopes followed
 * by the MCP fence, as they stand now.
 *
 * @param config - Runtime config.
 * @param insider - The insider.
 * @returns The identity, or undefined when the insider has no login seed.
 */
export function mcpKeyIdentityOf(
  config: RuntimeConfig,
  insider: ResolvedInsider,
): Identity | undefined {
  if (!insider.seed) return undefined;
  return {
    kind: 'mcpKey',
    name: insider.email,
    email: insider.email,
    seed: insider.seed,
    scopes: [...scopeListOf(insider.scopes), ...mcpFence(config)],
  };
}
