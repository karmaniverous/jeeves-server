/**
 * Which entries of a folder a caller may see in a listing: a folder when its scopes let them navigate it, a file when they may read it. Listed entries are checked on every path they resolve to (`auth/resolvedScope.ts`, real paths); a subfolder's children are counted for `itemCount` by the same rule on their spelled paths, and a child that is a link (symbolic link or junction) also on the path it resolves to, so a count costs a real-path lookup per link, not per child. Hidden entries (out of scope or behind the MCP fence, Decision 71) are never shown or counted. Reads the file system only for listed entries and links, and only when scopes apply.
 *
 * @packageDocumentation
 */

import type fs from 'node:fs';
import path from 'node:path';

import {
  canAccessResolved,
  canNavigateResolved,
} from '../auth/resolvedScope.js';
import {
  canAccessPath,
  canNavigatePath,
  type ScopeList,
} from '../auth/scopeAccess.js';
import { fsPathToUrl, type RootEntry } from '../util/platform.js';

/** Whether a caller may see an entry of a folder. */
export type EntryVisibility = (dir: string, entry: fs.Dirent) => boolean;

/**
 * The visibility rule of a caller's scopes.
 *
 * @param scopes - The caller's scope list (empty: unrestricted).
 * @param roots - The roots.
 * @returns The rule, or null when every entry is visible.
 */
export function entryVisibility(
  scopes: ScopeList,
  roots: RootEntry[],
): EntryVisibility | null {
  if (scopes.length === 0) return null;
  return (dir, entry) => {
    const urlPath = fsPathToUrl(path.join(dir, entry.name), roots);
    return entry.isDirectory()
      ? canNavigateResolved(urlPath, scopes, () => roots)
      : canAccessResolved(urlPath, scopes, () => roots);
  };
}

/**
 * The counting rule of a caller's scopes, for a subfolder's `itemCount`:
 * {@link entryVisibility} for a link, the spelled-path rule (no real-path
 * lookup) for anything else.
 *
 * @param scopes - The caller's scope list (empty: unrestricted).
 * @param roots - The roots.
 * @returns The rule, or null when every entry counts.
 */
export function countVisibility(
  scopes: ScopeList,
  roots: RootEntry[],
): EntryVisibility | null {
  const resolved = entryVisibility(scopes, roots);
  if (resolved === null) return null;
  return (dir, entry) => {
    if (entry.isSymbolicLink()) return resolved(dir, entry);
    const urlPath = fsPathToUrl(path.join(dir, entry.name), roots);
    return entry.isDirectory()
      ? canNavigatePath(urlPath, scopes)
      : canAccessPath(urlPath, scopes);
  };
}
