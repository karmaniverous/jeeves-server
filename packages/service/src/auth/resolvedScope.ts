/**
 * Scope checks on the path a request resolves to, not only the string it spells (review of PR #330): a doubled separator, a link inside a root, an NTFS stream suffix, a trailing dot or space, or an 8.3 short name can name a fenced or denied file under another spelling. The canonical browse path is the real path of the file (or of its nearest existing folder, for a path not yet created) mapped back through the roots, as the MCP fence maps its protected paths. Reads the file system; used only when scopes apply.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import { fsPathToUrl, type RootEntry, urlPathToFs } from '../util/platform.js';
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
 * The canonical browse path of a browse path: what it resolves to on disk,
 * mapped back through the roots.
 *
 * @param urlPath - The browse path (leading `/`).
 * @param roots - The roots.
 * @param platform - The platform (default: this process's).
 * @returns The canonical browse path; the path with doubled separators
 *   collapsed when no root holds it; or null for a Windows path that names
 *   an NTFS stream (a `:` past the drive), which is never in scope.
 */
export function canonicalBrowsePath(
  urlPath: string,
  roots: RootEntry[],
  platform: NodeJS.Platform = process.platform,
): string | null {
  const fsPath = urlPathToFs(urlPath, roots, platform);
  if (fsPath === null) return urlPath.replace(/\/{2,}/g, '/');
  if (platform === 'win32' && fsPath.slice(2).includes(':')) return null;
  return fsPathToUrl(realPathOfNearest(path.resolve(fsPath)), roots, platform);
}

/**
 * Check `urlPath` and its canonical spelling against the scopes.
 *
 * @param check - The scope check.
 * @returns The check on both spellings.
 */
const onBothSpellings =
  (check: (urlPath: string, scopes: ScopeList) => boolean) =>
  (urlPath: string, scopes: ScopeList, roots: RootEntry[]): boolean => {
    if (scopes.length === 0) return true;
    if (!check(urlPath, scopes)) return false;
    const canonical = canonicalBrowsePath(urlPath, roots);
    return (
      canonical !== null && (canonical === urlPath || check(canonical, scopes))
    );
  };

/**
 * True when the scopes grant access to the content at `urlPath` under its
 * spelling and its canonical spelling.
 */
export const canAccessResolved = onBothSpellings(canAccessPath);

/**
 * True when the scopes allow navigating the directory at `urlPath` under
 * its spelling and its canonical spelling.
 */
export const canNavigateResolved = onBothSpellings(canNavigatePath);
