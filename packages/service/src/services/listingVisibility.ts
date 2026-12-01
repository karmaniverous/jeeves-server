/**
 * Which entries of a folder a caller may see in a listing: a folder when its scopes let them navigate it, a file when they may read it, each checked on every path it resolves to (`auth/resolvedScope.ts`). One rule for the listing itself and for a subfolder's `itemCount`, so hidden entries (out of scope or behind the MCP fence, Decision 71) are never shown or counted. Reads the file system (real paths) only when scopes apply.
 *
 * @packageDocumentation
 */

import type fs from 'node:fs';
import path from 'node:path';

import {
  canAccessResolved,
  canNavigateResolved,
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
