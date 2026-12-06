/**
 * Seeds derived from a caller's own seed for one purpose alone, so that no
 * share key (signed with the seed itself) can ever be a key of that
 * purpose: event links (Decision 74), download links (Decision 43) and
 * upload links (Decision 97); and the keys a link carries, signed with one.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';

/**
 * `HMAC-SHA256(seed, label)` in full: a secret no share key reveals.
 *
 * @param seed - The caller's own seed.
 * @param label - The purpose's derivation label.
 * @returns The derived seed, as 64 hex characters.
 */
export function deriveSeed(seed: string, label: string): string {
  return crypto.createHmac('sha256', seed).update(label).digest('hex');
}

/**
 * A link's key: an HMAC of `message` under the seed derived from `seed`
 * for `label`, cut to 32 hex characters.
 *
 * @param seed - The signer's own seed.
 * @param label - The purpose's derivation label.
 * @param message - What the key covers.
 * @returns A 32-character hex key.
 */
export function derivedLinkKey(
  seed: string,
  label: string,
  message: string,
): string {
  return crypto
    .createHmac('sha256', deriveSeed(seed, label))
    .update(message)
    .digest('hex')
    .substring(0, 32);
}

/**
 * A browse path as a link key covers it: as spelt, without leading or
 * trailing slashes.
 *
 * @param urlPath - The browse path.
 * @returns It, trimmed.
 */
export const exactLinkPath = (urlPath: string): string =>
  urlPath.replace(/^\/+|\/+$/g, '');
