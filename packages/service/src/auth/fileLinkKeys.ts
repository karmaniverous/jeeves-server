/**
 * Download-link keys (Decision 43; T30, #351 finding 1): a key valid for
 * exactly one file, as spelt. It is signed with a seed derived from the
 * signer's own for this purpose alone, over the path with its case kept, so
 * unlike a path share key (lower-cased, and valid for every path beneath
 * the one signed) it opens no descendant and no case variant: a link to a
 * file named like a fenced folder can't reach what the fence protects. A
 * link minted through a grant is signed with the insider's login seed under
 * a label of its own and over the grant id too (spec 3.19 §5.4), so it is
 * refused once the grant is gone (`grantLinks.ts`).
 *
 * @packageDocumentation
 */

import { derivedLinkKey, exactLinkPath } from './derivedSeed.js';

/** The label the download-link seed is derived under. */
const FILE_LINK_SEED_LABEL = 'jeeves-server:file-link';

/** The label a grant's download-link seed is derived under. */
const GRANT_FILE_LINK_SEED_LABEL = 'jeeves-server:grant-file-link';

/**
 * The download-link key for one file.
 *
 * @param seed - The signer's own seed.
 * @param urlPath - The file's browse path (leading `/` optional), as spelt.
 * @param exp - Expiry (Unix ms, as a string).
 * @param grantId - The grant it was minted through, if any.
 * @returns A 32-character hex key.
 */
export function computeFileLinkKey(
  seed: string,
  urlPath: string,
  exp: string,
  grantId?: string,
): string {
  const terms = `${exactLinkPath(urlPath)}|${exp}`;
  return grantId === undefined
    ? derivedLinkKey(seed, FILE_LINK_SEED_LABEL, terms)
    : derivedLinkKey(seed, GRANT_FILE_LINK_SEED_LABEL, `${terms}|${grantId}`);
}
