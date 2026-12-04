/**
 * Download-link keys (Decision 43; T30, #351 finding 1): a key valid for
 * exactly one file, as spelt. It is signed with a seed derived from the
 * signer's own for this purpose alone, over the path with its case kept, so
 * unlike a path share key (lower-cased, and valid for every path beneath
 * the one signed) it opens no descendant and no case variant: a link to a
 * file named like a fenced folder can't reach what the fence protects.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';

import { deriveSeed } from './derivedSeed.js';

/** The label the download-link seed is derived under. */
const FILE_LINK_SEED_LABEL = 'jeeves-server:file-link';

/**
 * The download-link key for one file.
 *
 * @param seed - The signer's own seed.
 * @param urlPath - The file's browse path (leading `/` optional), as spelt.
 * @param exp - Expiry (Unix ms, as a string).
 * @returns A 32-character hex key.
 */
export function computeFileLinkKey(
  seed: string,
  urlPath: string,
  exp: string,
): string {
  const exact = urlPath.replace(/^\/+|\/+$/g, '');
  return crypto
    .createHmac('sha256', deriveSeed(seed, FILE_LINK_SEED_LABEL))
    .update(`${exact}|${exp}`)
    .digest('hex')
    .substring(0, 32);
}
