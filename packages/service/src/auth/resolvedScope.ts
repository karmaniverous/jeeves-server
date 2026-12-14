/**
 * Scope checks on the path a request resolves to, not only the string it spells (reviews of PR #330): a doubled separator, a link inside a root, an NTFS stream suffix or an 8.3 short name can name a fenced or denied file under another spelling. The request's own spelling must pass the scopes as before; the paths it resolves to (its lexically normalised spelling and its real path, under every root's configured and real folder) may only add denials: no scope object's deny rules may refuse any of them (for a folder, as navigation reads them). So a scoped identity keeps what its allow rules reached in 3.16.1 (through a link inside an allowed folder, under an overlapping root), except where an explicit allow under one spelling was all that overrode a deny written for the same file under another; and a deny, the MCP fence's included, holds under every spelling. Reads the file system; only when scopes apply.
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
 * its own spelling under no root (as the MCP fence spells such a path).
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
 * The canonical browse paths of a browse path: its lexically normalised
 * spelling and what it resolves to on disk, under every root that holds
 * them.
 *
 * @param urlPath - The browse path (leading `/`).
 * @param roots - The roots.
 * @param platform - The platform (default: this process's).
 * @returns The browse paths; the path with doubled separators collapsed
 *   when no root holds it; or null for a Windows path that names an NTFS
 *   stream (a `:` past the drive), which is never in scope.
 */
export function canonicalBrowsePaths(
  urlPath: string,
  roots: RootEntry[],
  platform: NodeJS.Platform = process.platform,
): string[] | null {
  const fsPath = urlPathToFs(urlPath, roots, platform);
  if (fsPath === null) return [urlPath.replace(/\/{2,}/g, '/')];
  if (platform === 'win32' && fsPath.slice(2).includes(':')) return null;
  const lexical = path.resolve(fsPath);
  return [
    ...new Set([
      ...browsePathsOf(lexical, roots, platform),
      ...browsePathsOf(realPathOfNearest(lexical), roots, platform),
    ]),
  ];
}

/**
 * A scope check on a request's spelling, plus a deny check on every path
 * it resolves to.
 *
 * @param check - The scope check of the spelling.
 * @param denies - The deny check of one scope object.
 * @returns The check; `rootsOf` is called only when scopes apply.
 */
const resolvedCheck =
  (
    check: (urlPath: string, scopes: ScopeList) => boolean,
    denies: (urlPath: string, scopes: NormalizedScopes) => boolean,
  ) =>
  (urlPath: string, scopes: ScopeList, rootsOf: () => RootEntry[]): boolean => {
    if (scopes.length === 0) return true;
    if (!check(urlPath, scopes)) return false;
    const resolved = canonicalBrowsePaths(urlPath, rootsOf());
    return (
      resolved !== null &&
      !resolved.some((p) => scopes.some((s) => denies(p, s)))
    );
  };

/**
 * True when the scopes grant access to the content at `urlPath` and deny
 * none of the paths it resolves to.
 */
export const canAccessResolved = resolvedCheck(canAccessPath, deniesAccess);

/**
 * True when the scopes allow navigating the directory at `urlPath` and deny
 * navigating none of the paths it resolves to.
 */
export const canNavigateResolved = resolvedCheck(
  canNavigatePath,
  deniesNavigation,
);
