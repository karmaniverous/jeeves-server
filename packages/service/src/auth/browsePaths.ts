/**
 * Every browse path one file is known by: its address under each root whose folder holds it (roots may lie inside each other), and its other spellings, the real path behind a symbolic link among them. The scope checks (`resolvedScope.ts`) decide by these. Reads the file system: real paths.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import { fsPathToUrl, type RootEntry, urlPathToFs } from '../util/platform.js';

/**
 * The real path of a file system path, or of its nearest existing folder
 * with the rest appended when it doesn't exist (yet).
 *
 * @param fsPath - An absolute path.
 * @returns The real path.
 */
export function realPathOfNearest(fsPath: string): string {
  try {
    return fs.realpathSync.native(fsPath);
  } catch {
    const parent = path.dirname(fsPath);
    if (parent === fsPath) return fsPath;
    return path.join(realPathOfNearest(parent), path.basename(fsPath));
  }
}

/** Each root folder's real path, looked up once per folder. */
const rootRealPaths = new Map<string, string>();

/**
 * The real path of a root's folder (a root may sit behind a link, a subst
 * or a mapped drive), cached.
 *
 * @param root - The root.
 * @returns Its folder's real path.
 */
function rootRealPath(root: RootEntry): string {
  let real = rootRealPaths.get(root.fsPath);
  if (real === undefined) {
    real = realPathOfNearest(root.fsPath);
    rootRealPaths.set(root.fsPath, real);
  }
  return real;
}

/**
 * The browse path of a file system path under one folder of a root.
 *
 * @param fsPath - The file system path.
 * @param rootId - The root's id.
 * @param folder - The root's folder (configured or real).
 * @param platform - The platform.
 * @returns The browse path, or null when the folder doesn't hold it.
 */
function underFolder(
  fsPath: string,
  rootId: string,
  folder: string,
  platform: NodeJS.Platform,
): string | null {
  const sep = platform === 'win32' ? '\\' : '/';
  const base = folder.replace(/[\\/]+$/, '');
  if (fsPath === base) return `/${rootId}`;
  if (!fsPath.startsWith(base + sep)) return null;
  return `/${rootId}/${fsPath
    .slice(base.length + 1)
    .split(sep)
    .join('/')}`;
}

/**
 * The browse paths of a file system path under the roots that hold it: one
 * per root whose configured or real folder holds it (roots may overlap or
 * sit behind links); none when no root does.
 *
 * @param fsPath - The file system path.
 * @param roots - The roots.
 * @param platform - The platform.
 * @returns The browse paths.
 */
export function rootBrowsePathsOf(
  fsPath: string,
  roots: RootEntry[],
  platform: NodeJS.Platform,
): string[] {
  const urls = new Set<string>();
  for (const root of roots)
    for (const folder of [root.fsPath, rootRealPath(root)]) {
      const url = underFolder(fsPath, root.id, folder, platform);
      if (url !== null) urls.add(url);
    }
  return [...urls];
}

/**
 * Every browse path of a file system path: {@link rootBrowsePathsOf}, or
 * its own spelling under no root.
 *
 * @param fsPath - The file system path.
 * @param roots - The roots.
 * @param platform - The platform.
 * @returns The browse paths.
 */
export function browsePathsOf(
  fsPath: string,
  roots: RootEntry[],
  platform: NodeJS.Platform,
): string[] {
  const urls = rootBrowsePathsOf(fsPath, roots, platform);
  return urls.length > 0 ? urls : [fsPathToUrl(fsPath, roots, platform)];
}

/**
 * The address of a root as a folder of another, where a person finds it by
 * opening one folder after another: no link leads to it on the way.
 *
 * @param root - The root.
 * @param outer - The other root.
 * @param platform - The platform (default: this process's).
 * @returns The browse path, or null when it isn't a folder of the other.
 */
export function folderInRoot(
  root: RootEntry,
  outer: RootEntry,
  platform: NodeJS.Platform = process.platform,
): string | null {
  const folder = root.fsPath.replace(/[\\/]+$/, '');
  const address = underFolder(folder, outer.id, outer.fsPath, platform);
  if (address === null || address === `/${outer.id}`) return null;
  const real = underFolder(
    rootRealPath(root),
    outer.id,
    rootRealPath(outer),
    platform,
  );
  return real === address ? address : null;
}

/** The other browse paths of what a browse path names. */
interface OtherPaths {
  /**
   * Its address under the configured folder of every root that holds it, no
   * link followed: one of them in scope is enough.
   */
  addresses: string[];
  /** Everything it is also known by, which may only add denials. */
  spellings: () => string[];
}

/**
 * The other browse paths of what a browse path names.
 *
 * @param urlPath - The browse path (leading `/`).
 * @param roots - The roots.
 * @param followLinks - Whether the spellings include its real path.
 * @param platform - The platform (default: this process's).
 * @returns The paths; the path with doubled separators collapsed when no
 *   root holds it; or null for a Windows path that names an NTFS stream (a
 *   `:` past the drive), which is never in scope.
 */
export function otherPathsOf(
  urlPath: string,
  roots: RootEntry[],
  followLinks: boolean,
  platform: NodeJS.Platform = process.platform,
): OtherPaths | null {
  const fsPath = urlPathToFs(urlPath, roots, platform);
  if (fsPath === null)
    return {
      addresses: [],
      spellings: () => [urlPath.replace(/\/{2,}/g, '/')],
    };
  if (platform === 'win32' && fsPath.slice(2).includes(':')) return null;
  const lexical = path.resolve(fsPath);
  return {
    addresses: roots
      .flatMap(
        (root) => underFolder(lexical, root.id, root.fsPath, platform) ?? [],
      )
      // A root id may hold a `/`, so an address could name another file.
      .filter((address) => {
        const named = urlPathToFs(address, roots, platform);
        return named !== null && path.resolve(named) === lexical;
      }),
    spellings: () => [
      ...new Set([
        ...browsePathsOf(lexical, roots, platform),
        ...(followLinks
          ? browsePathsOf(realPathOfNearest(lexical), roots, platform)
          : []),
      ]),
    ],
  };
}
