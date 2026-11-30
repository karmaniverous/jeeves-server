/**
 * Scope checks on the path a request resolves to, not only the string it spells (reviews of PR #330): a doubled separator, a link inside a root, an NTFS stream suffix or an 8.3 short name can name a fenced or denied file under another spelling. The request's own spelling must pass the scopes as before; the paths it resolves to may only add denials: no scope object's deny rules may match any of them. So a scoped identity keeps every path its allow rules reached in 3.16.1 (through a link inside an allowed folder, under an overlapping root), and a deny, the MCP fence's included, holds under every spelling. Reads the file system; only when scopes apply.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import type { NormalizedScopes } from '../config/types.js';
import {
  fsPathToUrl,
  type RootEntry,
  rootUrlOf,
  urlPathToFs,
} from '../util/platform.js';
import { _pathMatchesPatterns as pathMatchesPatterns } from './keys.js';
import {
  canAccessPath,
  canNavigatePath,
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

/**
 * Every browse path of a file system path: on Windows its drive spelling;
 * elsewhere one per root that holds it (roots may overlap), or its own
 * spelling under no root (as the MCP fence spells such a path).
 *
 * @param fsPath - The file system path.
 * @param roots - The roots.
 * @param platform - The platform.
 * @returns The browse paths.
 */
function browsePathsOf(
  fsPath: string,
  roots: RootEntry[],
  platform: NodeJS.Platform,
): string[] {
  if (platform === 'win32') return [fsPathToUrl(fsPath, roots, platform)];
  const urls = roots.flatMap(
    (root) => rootUrlOf(fsPath, [root], platform) ?? [],
  );
  return urls.length > 0 ? urls : [fsPath];
}

/**
 * The canonical browse paths of a browse path: what it resolves to on
 * disk, under every root that holds it.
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
  return browsePathsOf(
    realPathOfNearest(path.resolve(fsPath)),
    roots,
    platform,
  );
}

/**
 * True when one scope object's deny rules match a path: an explicit deny,
 * or a named deny its explicit allow doesn't override (as
 * `pathMatchesScopes` orders them).
 *
 * @param urlPath - The path.
 * @param scopes - The scope object.
 * @returns Whether it denies the path.
 */
function denies(urlPath: string, scopes: NormalizedScopes): boolean {
  const matches = (patterns: string[]) =>
    pathMatchesPatterns(urlPath, patterns);
  if (matches(scopes.explicitDeny)) return true;
  if (matches(scopes.explicitAllow)) return false;
  return matches(scopes.deny);
}

/**
 * A scope check on a request's spelling, plus the deny rules on every path
 * it resolves to.
 *
 * @param check - The scope check of the spelling.
 * @returns The check; `rootsOf` is called only when scopes apply.
 */
const resolvedCheck =
  (check: (urlPath: string, scopes: ScopeList) => boolean) =>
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
export const canAccessResolved = resolvedCheck(canAccessPath);

/**
 * True when the scopes allow navigating the directory at `urlPath` and deny
 * none of the paths it resolves to.
 */
export const canNavigateResolved = resolvedCheck(canNavigatePath);
