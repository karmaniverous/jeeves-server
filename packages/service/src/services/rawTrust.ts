/**
 * Which file a raw request serves and whether it is trusted to run active content (Decision 187): trusted when its browse path as requested, and the browse path of the file it names, as read from disk, under every root that holds it, match one of `raw.trustedPaths`, globs matched as scope patterns are (picomatch, case-insensitive, a leading `/` optional). A file no root holds is never trusted, so a link inside a trusted folder to a file outside it, or a doubled separator, gains no trust; where roots overlap, each root's spelling of the file must be listed. For a trusted spelling the real path is resolved once and the bytes are read from it, so the decision is about the file served; anything that can't be resolved, and a Windows stream path, fails closed. Touches the file system only for a path whose spelling matches a glob.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import { _pathMatchesPatterns as pathMatchesPatterns } from '../auth/keys.js';
import { rootBrowsePathsOf } from '../auth/resolvedScope.js';
import type { RootEntry } from '../util/platform.js';

/** A glob or path with exactly one leading `/`, as browse paths are spelt. */
const rooted = (value: string): string => `/${value.replace(/^\/+/, '')}`;

/** The file a raw request reads, and whether its active content may run. */
export interface RawTarget {
  /** The path to read the bytes from. */
  path: string;
  /** Whether it is under a trusted path. */
  trusted: boolean;
}

/** What {@link rawTarget} needs to decide. */
export interface RawTargetOptions {
  /** The configured globs (`raw.trustedPaths`). */
  trustedPaths: readonly string[];
  /** The roots, read only when the spelling matches a glob. */
  rootsOf: () => RootEntry[];
  /** The platform (default: this process's). */
  platform?: NodeJS.Platform;
  /** The real path of a file system path (default: `fs.realpathSync.native`). */
  realpath?: (fsPath: string) => string;
}

/**
 * The file a raw request reads and whether it is trusted.
 *
 * @param urlPath - The browse path, as the request spells it.
 * @param resolved - Its file system path, lexically resolved.
 * @param options - The globs, the roots and the platform.
 * @returns `resolved`, untrusted, unless the spelling matches a glob; then
 *   the real path, trusted when some root holds it and its browse path
 *   under every such root matches.
 */
export function rawTarget(
  urlPath: string,
  resolved: string,
  options: RawTargetOptions,
): RawTarget {
  const untrusted = { path: resolved, trusted: false };
  const patterns = options.trustedPaths.map(rooted);
  if (!pathMatchesPatterns(rooted(urlPath), patterns)) return untrusted;
  const platform = options.platform ?? process.platform;
  let real: string;
  try {
    real = (options.realpath ?? fs.realpathSync.native)(resolved);
  } catch {
    return untrusted;
  }
  // A `:` past the drive names an NTFS stream: never trusted.
  if (platform === 'win32' && real.slice(2).includes(':')) return untrusted;
  const urls = rootBrowsePathsOf(real, options.rootsOf(), platform);
  return {
    path: real,
    trusted:
      urls.length > 0 && urls.every((p) => pathMatchesPatterns(p, patterns)),
  };
}
