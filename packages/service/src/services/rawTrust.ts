/**
 * Whether a raw file's browse path is trusted to run active content (Decision 187): it, and every path it resolves to on disk, match one of `raw.trustedPaths`, globs matched as scope patterns are (picomatch, case-insensitive, a leading `/` optional). So a link inside a trusted folder to a file outside it, or a doubled separator, gains no trust; where roots overlap, each root's spelling of the file must be listed. Reads the file system only for a path whose spelling matches a glob.
 *
 * @packageDocumentation
 */

import { _pathMatchesPatterns as pathMatchesPatterns } from '../auth/keys.js';
import { canonicalBrowsePaths } from '../auth/resolvedScope.js';
import type { RootEntry } from '../util/platform.js';

/** A glob or path with exactly one leading `/`, as browse paths are spelt. */
const rooted = (value: string): string => `/${value.replace(/^\/+/, '')}`;

/**
 * Whether the file at a browse path is under a trusted path.
 *
 * @param urlPath - The file's browse path, as the request spells it.
 * @param trustedPaths - The configured globs (`raw.trustedPaths`).
 * @param rootsOf - The roots, read only when the spelling matches a glob.
 * @returns `true` when the path and every path it resolves to match a glob.
 */
export function isTrustedRawPath(
  urlPath: string,
  trustedPaths: readonly string[],
  rootsOf: () => RootEntry[],
): boolean {
  const patterns = trustedPaths.map(rooted);
  const spelt = rooted(urlPath);
  if (!pathMatchesPatterns(spelt, patterns)) return false;
  const resolved = canonicalBrowsePaths(spelt, rootsOf());
  return (
    resolved !== null && resolved.every((p) => pathMatchesPatterns(p, patterns))
  );
}
