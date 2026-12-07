/**
 * `verifyPkceS256`: the RFC 7636 S256 check of a `code_verifier` against the `code_challenge` stored with the code, compared in constant time.
 *
 * Pure. Only S256 exists in this profile (§4); a malformed verifier or
 * challenge never matches.
 *
 * @packageDocumentation
 */

import { createHash, timingSafeEqual } from 'node:crypto';

/** RFC 7636 §4.1: 43 to 128 unreserved characters. */
export const PKCE_VERIFIER = /^[A-Za-z0-9\-._~]{43,128}$/;

/** RFC 7636 §4.2: an S256 challenge is 43 base64url characters. */
export const PKCE_S256_CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

/**
 * Whether `verifier` is the S256 pre-image of `challenge`.
 *
 * @param verifier - The `code_verifier` the token request sent.
 * @param challenge - The `code_challenge` the authorize request sent.
 * @returns `true` only when both are well formed and
 *   `BASE64URL(SHA256(verifier))` equals `challenge`.
 */
export function verifyPkceS256(verifier: string, challenge: string): boolean {
  if (!PKCE_VERIFIER.test(verifier) || !PKCE_S256_CHALLENGE.test(challenge))
    return false;
  const computed = Buffer.from(
    createHash('sha256').update(verifier, 'ascii').digest('base64url'),
    'ascii',
  );
  return timingSafeEqual(computed, Buffer.from(challenge, 'ascii'));
}
