/**
 * Seeds derived from a caller's own seed for one purpose alone, so that no
 * share key (signed with the seed itself) can ever be a key of that
 * purpose: event links (Decision 74) and download links (Decision 43).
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
