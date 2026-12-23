/**
 * Cryptographic utilities for HMAC key computation and verification.
 *
 * The link-key functions (`computeInsiderKey`, `computeOutsiderKeyWithExpiry`,
 * `computePathKey`) are re-exported from `@karmaniverous/jeeves`, which holds
 * the one implementation (#307). The deep-share key and the timing-safe
 * comparison stay here: jeeves has no equivalent.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';

export {
  computeInsiderKey,
  computeOutsiderKeyWithExpiry,
  computePathKey,
} from '@karmaniverous/jeeves';

/**
 * Deep share key parameters
 */
export interface DeepShareParams {
  /**
   * How many links deep the recipient may go from the shared page; 0 opens that
   * page alone.
   */
  depth: number;
  /** Whether a followed link may lead to a directory. */
  dirs: boolean;
  /**
   * The paths followed so far, the shared one first, as compressed JSON. Its
   * length is what uses up `depth`.
   */
  stack: string; // lz-string compressToEncodedURIComponent'd path stack
  /**
   * When the link expires, as Unix milliseconds in a string. Absent, it never
   * does.
   */
  exp?: string;
}

/**
 * Compute deep share key: HMAC-SHA256(seed, path + "|" + d + "|" + dirs + "|" + stack + "|" + exp)
 * Used for share links with depth \> 0 or dirs enabled.
 */
export function computeDeepShareKey(
  seed: string,
  urlPath: string,
  params: DeepShareParams,
): string {
  const normalized = urlPath.toLowerCase().replace(/^\/+|\/+$/g, '');
  const data = `${normalized}|${String(params.depth)}|${params.dirs ? '1' : '0'}|${params.stack}|${params.exp ?? ''}`;
  const hash = crypto.createHmac('sha256', seed).update(data).digest('hex');
  return hash.substring(0, 32);
}

/** HMAC message of the MCP key derivation (Decision 38). */
export const MCP_KEY_LABEL = 'jeeves-server:mcp-key';

/**
 * The MCP key of an insider's MCP seed (Decision 33): HMAC-SHA256 of
 * {@link MCP_KEY_LABEL} keyed with the seed, as 64 hex characters. Its own
 * derivation label, never `computeInsiderKey`'s, so an MCP key and an
 * insider key can never be mistaken for each other (Decision 38).
 *
 * @param mcpSeed - The insider's MCP seed (`mcpSeed`).
 * @returns The key, sent as `Authorization: Bearer <key>`.
 */
export function computeMcpKey(mcpSeed: string): string {
  return crypto
    .createHmac('sha256', mcpSeed)
    .update(MCP_KEY_LABEL)
    .digest('hex');
}

/**
 * Timing-safe string comparison
 */
export function timingSafeEqual(a: string, b: string): boolean {
  try {
    return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  } catch {
    return false;
  }
}
