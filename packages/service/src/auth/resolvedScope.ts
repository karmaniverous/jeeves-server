/**
 * Scope checks on the file a request names, not only the string it spells. A file has one address under every root whose folder holds it (roots may lie inside each other), and it is the same file at each. So one address in scope is enough, whichever the request uses, and a deny on any address holds for all of them. Other spellings may only add denials (reviews of PR #330): a doubled separator, an NTFS stream suffix, an 8.3 short name, and the real path behind a symbolic link, under every root's configured and real folder. A link therefore never opens what no address of the link itself allows. The one thing given up: an explicit allow of one address doesn't override a deny written for the same file under another. The `Resolved` checks read the file system, and only when scopes apply; the `Address` checks don't, and suit loops over entries whose links are looked at elsewhere.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import type { NormalizedScopes } from '../config/types.js';
import { fsPathToUrl, type RootEntry, urlPathToFs } from '../util/platform.js';
import {
  canAccessPath,
  canNavigatePath,
  deniesAccess,
  deniesNavigation,
  type ScopeList,
} from './scopeAccess.js';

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
function otherPathsOf(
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
    addresses: roots.flatMap(
      (root) => underFolder(lexical, root.id, root.fsPath, platform) ?? [],
    ),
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

/** A scope check of what a browse path names; `rootsOf` is called only when scopes apply. */
type FileCheck = (
  urlPath: string,
  scopes: ScopeList,
  rootsOf: () => RootEntry[],
) => boolean;

/**
 * A scope check on every address of what a browse path names: each scope
 * object must allow one of them, and none may deny any spelling.
 *
 * @param allows - The scope check of one path.
 * @param denies - The deny check of one scope object.
 * @param followLinks - Whether the real path may add denials.
 * @returns The check.
 */
const fileCheck =
  (
    allows: (urlPath: string, scopes: ScopeList) => boolean,
    denies: (urlPath: string, scopes: NormalizedScopes) => boolean,
    followLinks: boolean,
  ): FileCheck =>
  (urlPath, scopes, rootsOf) => {
    if (scopes.length === 0) return true;
    const other = otherPathsOf(urlPath, rootsOf(), followLinks);
    if (other === null) return false;
    const addresses = [...new Set([urlPath, ...other.addresses])];
    // The allow first: nothing is looked up on disk for a path out of scope.
    return (
      scopes.every((s) => addresses.some((p) => allows(p, [s]))) &&
      !other.spellings().some((p) => scopes.some((s) => denies(p, s)))
    );
  };

/** True when the scopes grant access to the content `urlPath` names. */
export const canAccessResolved = fileCheck(canAccessPath, deniesAccess, true);

/** True when the scopes allow navigating the directory `urlPath` names. */
export const canNavigateResolved = fileCheck(
  canNavigatePath,
  deniesNavigation,
  true,
);

/** {@link canAccessResolved} without the real path: no file system access. */
export const canAccessAddress = fileCheck(canAccessPath, deniesAccess, false);

/** {@link canNavigateResolved} without the real path: no file system access. */
export const canNavigateAddress = fileCheck(
  canNavigatePath,
  deniesNavigation,
  false,
);

/**
 * Predicate over entries below a directory: given an entry's `/`- or
 * `\`-separated path relative to that directory, decides inclusion.
 */
type EntryFilter = (
  relativePath: string,
  isDirectory: boolean,
) => boolean;

/**
 * Build the {@link EntryFilter} for archiving the directory at `dirUrlPath`
 * under `scopes`: files must be in scope, directories navigable. Directory
 * archive export and its size limit both use it, so they always agree.
 *
 * @param dirUrlPath - The directory's browse path.
 * @param scopes - The scope list.
 * @param roots - The roots.
 * @returns The filter.
 */
export function scopedEntryFilter(
  dirUrlPath: string,
  scopes: ScopeList,
  roots: RootEntry[],
): EntryFilter {
  const base = dirUrlPath.replace(/\/+$/, '');
  return (relativePath, isDirectory) => {
    const entryUrlPath = `${base}/${relativePath.replace(/\\/g, '/')}`;
    return isDirectory
      ? canNavigateAddress(entryUrlPath, scopes, () => roots)
      : canAccessAddress(entryUrlPath, scopes, () => roots);
  };
}
