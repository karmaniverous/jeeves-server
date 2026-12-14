/**
 * Whether a raw file is trusted to run active content (Decision 187): its browse path as requested, and the browse path of the file it names, as read from disk, under every root that holds it, match one of `raw.trustedPaths`, globs matched as scope patterns are (picomatch, case-insensitive, a leading `/` optional). A file under no root is never trusted, so a link inside a trusted folder to a file outside it, or a doubled separator, gains no trust; where roots overlap, each root's spelling of the file must be listed. The caller passes the real path it reads the bytes from, so the decision is about the file served. Pure but for each root's real folder, and only for a path whose spelling matches a glob.
 *
 * @packageDocumentation
 */

import { _pathMatchesPatterns as pathMatchesPatterns } from '../auth/keys.js';
import { rootBrowsePathsOf } from '../auth/resolvedScope.js';
import type { RootEntry } from '../util/platform.js';

/** A glob or path with exactly one leading `/`, as browse paths are spelt. */
const rooted = (value: string): string => `/${value.replace(/^\/+/, '')}`;

/** The file a raw request serves, as the caller resolved it. */
export interface RawFile {
  /** The browse path, as the request spells it. */
  urlPath: string;
  /** The real path the bytes are read from. */
  real: string;
}

/**
 * Whether a raw file is under a trusted path.
 *
 * @param file - The file served.
 * @param trustedPaths - The configured globs (`raw.trustedPaths`).
 * @param rootsOf - The roots, read only when the spelling matches a glob.
 * @param platform - The platform (default: this process's).
 * @returns `true` when the spelling, and the file's browse path under every
 *   root that holds it, match a glob, and some root holds it.
 */
export function isTrustedRawPath(
  file: RawFile,
  trustedPaths: readonly string[],
  rootsOf: () => RootEntry[],
  platform: NodeJS.Platform = process.platform,
): boolean {
  const patterns = trustedPaths.map(rooted);
  if (!pathMatchesPatterns(rooted(file.urlPath), patterns)) return false;
  const urls = rootBrowsePathsOf(file.real, rootsOf(), platform);
  return urls.length > 0 && urls.every((p) => pathMatchesPatterns(p, patterns));
}
