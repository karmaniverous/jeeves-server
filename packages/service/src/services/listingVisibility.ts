/**
 * Which entries of a folder a caller may see in a listing: a folder when its scopes let them navigate it, a file when they may read it. Listed entries are checked on every path they resolve to (`auth/resolvedScope.ts`, real paths); a subfolder's children are counted for `itemCount` by the same rule on their spelled paths only, so a count never costs a real-path lookup per child. Hidden entries (out of scope or behind the MCP fence, Decision 71) are never shown or counted; a link inside a subfolder that resolves to a denied path may still be counted (a count, never its name). Reads the file system only for listed entries, and only when scopes apply.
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
 * The counting rule of a caller's scopes: {@link entryVisibility} on the
 * spelled path only (no real-path lookups), for a subfolder's `itemCount`.
 *
 * @param scopes - The caller's scope list (empty: unrestricted).
 * @param roots - The roots.
 * @returns The rule, or null when every entry counts.
 */
export function countVisibility(
  scopes: ScopeList,
  roots: RootEntry[],
): EntryVisibility | null {
  if (scopes.length === 0) return null;
  return (dir, entry) => {
    const urlPath = fsPathToUrl(path.join(dir, entry.name), roots);
    return entry.isDirectory()
      ? canNavigatePath(urlPath, scopes)
      : canAccessPath(urlPath, scopes);
  };
}
