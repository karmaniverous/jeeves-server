/**
 * Outsider share links rooted at a path: the key and the relative
 * `/browse` URL that carries it (the key covers the decoded path; the URL
 * carries it percent-encoded, segment by segment). Shared by the share routes.
 *
 * @packageDocumentation
 */

import { computeFileLinkKey } from '../auth/fileLinkKeys.js';
import {
  computeDeepShareKey,
  computeOutsiderKeyWithExpiry,
  computePathKey,
  type DeepShareParams,
} from '../util/crypto.js';
import { encodeUrlPath } from '../util/platform.js';
import { deepShareQuery, pathKeyQuery } from '../util/shareQuery.js';
import { encodeStack } from './deepShareStack.js';

/** A generated share: the outsider key and its relative browse URL. */
export interface ShareLink {
  key: string;
  url: string;
}

/**
 * Path share for `targetPath`: an expiring key when `exp` is set, a plain
 * path key otherwise (which, on a directory, covers every file below it).
 */
export function createPathShare(
  seed: string,
  targetPath: string,
  exp?: string,
): ShareLink {
  const key = exp
    ? computeOutsiderKeyWithExpiry(seed, targetPath, exp)
    : computePathKey(seed, targetPath);
  return {
    key,
    url: `/browse${encodeUrlPath(targetPath)}?${pathKeyQuery(key, exp)}`,
  };
}

/**
 * Download link for exactly one file (Decision 43): an expiring key that
 * opens that path as spelt, never a path beneath it or a case variant; one
 * minted through a grant is bound to it (spec 3.19 §5.4).
 */
export function createFileLink(
  seed: string,
  filePath: string,
  exp: string,
  grantId?: string,
): ShareLink {
  const key = computeFileLinkKey(seed, filePath, exp, grantId);
  return {
    key,
    url: `/browse${encodeUrlPath(filePath)}?${pathKeyQuery(key, exp)}`,
  };
}

/** Deep share whose traversal stack starts at `targetPath`. */
export function createDeepShare(
  seed: string,
  targetPath: string,
  options: { depth: number; dirs: boolean; exp?: string },
): ShareLink {
  const params: DeepShareParams = {
    ...options,
    stack: encodeStack([targetPath]),
  };
  const key = computeDeepShareKey(seed, targetPath, params);
  return {
    key,
    url: `/browse${encodeUrlPath(targetPath)}?${deepShareQuery(key, params)}`,
  };
}
