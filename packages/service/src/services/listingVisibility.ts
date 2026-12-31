/**
 * Which entries of a folder a caller may see in a listing: a folder when its scopes let them navigate it, a file when they may read it. Listed entries are checked on every path they resolve to (`auth/resolvedScope.ts`, real paths); a subfolder's children are counted for `itemCount` by the same rule, with the subfolder's real path looked up once, and that of a child only when it is a link (symbolic link or junction), so a count costs no lookup per child. Entries out of scope are never shown or counted. Reads the file system only for listed entries and links, and only when scopes apply.
 *
 * @packageDocumentation
 */

import type fs from 'node:fs';
import path from 'node:path';

import {
  canAccessResolved,
  canNavigateResolved,
  scopedEntryFilter,
} from '../auth/resolvedScope.js';
import type { ScopeList } from '../auth/scopeAccess.js';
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
 * {@link entryVisibility} for a link, the folder's
 * {@link scopedEntryFilter} for anything else.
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
  const filters = new Map<string, ReturnType<typeof scopedEntryFilter>>();
  return (dir, entry) => {
    if (entry.isSymbolicLink()) return resolved(dir, entry);
    let filter = filters.get(dir);
    if (filter === undefined) {
      filter = scopedEntryFilter(fsPathToUrl(dir, roots), scopes, roots);
      filters.set(dir, filter);
    }
    return filter(entry.name, entry.isDirectory());
  };
}
