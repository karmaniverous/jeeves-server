/**
 * Directory listing: the `browse` handler (`GET /api/path/*`). Without listing parameters it answers as in 3.16 (every entry, folders first, by name); with any of `sort`, `order`, `name`, `type`, `limit` or `cursor` it answers one batch with `total`, `extensions` and `nextCursor`, and entries gain `modifiedAt` (Decision 40). Hidden entries are never listed or counted, and neither are the server's temporary siblings, for any caller (Decision 118).
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

import type { BrowseListingQuery } from '@karmaniverous/jeeves-server-core/catalog';

import { NotFound, Unauthorized } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { getConfig } from '../../config/index.js';
import { computeEntryLink } from '../../services/deepShareLinks.js';
import {
  canListDirectory,
  toDeepShareContext,
} from '../../services/deepShareStack.js';
import { listingBatch } from '../../services/listingBatch.js';
import {
  countVisibility,
  type EntryVisibility,
  entryVisibility,
} from '../../services/listingVisibility.js';
import { filterBreadcrumbsForOutsider } from '../../util/breadcrumbs.js';
import { breadcrumbParts, getRoots } from '../../util/platform.js';
import { hasTempSiblingName } from '../../util/tempSibling.js';
import { fsPathOf, NOT_FOUND_MESSAGE } from './routePath.js';
import { requireInScope } from './scopeGuard.js';

/** Result shape returned by {@link mapDirectoryEntry}. */
export interface DirectoryEntryInfo {
  name: string;
  type: 'file' | 'directory';
  ext: string;
  size: number | null;
  mtime: string | null;
  /** Full modification time; listings with parameters only. */
  modifiedAt?: string | null;
  itemCount: number | null;
  /**
   * Deep-share listings only: the entry's own share URL (opening it is a
   * step that consumes depth), or null when it may not be opened.
   */
  shareUrl?: string | null;
}

/** How {@link mapDirectoryEntry} describes an entry. */
export interface MapEntryOptions {
  /** The caller's counting rule: a folder counts only visible children. */
  countable?: EntryVisibility | null;
  /** Add the full modification time (`modifiedAt`). */
  modifiedAt?: boolean;
}

/** The number of children of a folder the caller may see, or null. */
async function countChildren(
  dir: string,
  countable: EntryVisibility | null | undefined,
): Promise<number | null> {
  try {
    if (!countable)
      return (await fsp.readdir(dir)).filter(
        (name) => !hasTempSiblingName(name),
      ).length;
    const children = await fsp.readdir(dir, { withFileTypes: true });
    return children.filter(
      (child) => !hasTempSiblingName(child.name) && countable(dir, child),
    ).length;
  } catch {
    return null; /* permission denied, etc. */
  }
}

/**
 * Map a single directory entry to its API representation.
 *
 * Uses async fs operations so the event loop is not blocked
 * when listing large directories.
 */
export async function mapDirectoryEntry(
  entry: fs.Dirent,
  parentDir: string,
  options: MapEntryOptions = {},
): Promise<DirectoryEntryInfo> {
  const entryPath = path.join(parentDir, entry.name);
  let size: number | null = null;
  let mtime: string | null = null;
  let modifiedAt: string | null = null;
  let itemCount: number | null = null;
  const ext = path.extname(entry.name).toLowerCase();
  try {
    const entryStats = await fsp.stat(entryPath);
    modifiedAt = entryStats.mtime.toISOString();
    mtime = modifiedAt.split('T')[0];
    if (entry.isDirectory())
      itemCount = await countChildren(entryPath, options.countable);
    else size = entryStats.size;
  } catch {
    /* ignore */
  }
  return {
    name: entry.name,
    type: entry.isDirectory() ? 'directory' : 'file',
    ext,
    size,
    mtime,
    ...(options.modifiedAt ? { modifiedAt } : {}),
    itemCount,
  };
}

/** The listing parameters of a query, or null when it sends none. */
function listingQuery(query: BrowseListingQuery): BrowseListingQuery | null {
  const { sort, order, name, type, limit, cursor } = query;
  const params = { sort, order, name, type, limit, cursor };
  return Object.values(params).some((v) => v !== undefined) ? params : null;
}

/**
 * `browse` (`GET /api/path/*`): a directory listing (scope-filtered; a
 * deep share's listing carries each entry's share URL) or a file's
 * metadata.
 */
export const directoryHandlers: HandlersFor<'browse'> = {
  browse: async ({ params, query }, request) => {
    // An empty path is redirected to /api/drives before this runs
    // (api/routes.ts).
    const reqPath = params['*'];
    const roots = getRoots(getConfig().roots);

    const resolved = fsPathOf(reqPath, roots);
    if (!fs.existsSync(resolved)) throw new NotFound(NOT_FOUND_MESSAGE);

    const stats = await fsp.stat(resolved);
    if (!stats.isDirectory()) {
      // Navigation access (ancestor of an allowed path) is not enough
      // for file metadata: the file itself must be in scope.
      requireInScope(request, reqPath);
      const ext = path.extname(resolved).toLowerCase();
      return ok({
        type: 'file' as const,
        path: reqPath,
        ext,
        size: stats.size,
        mtime: stats.mtime.toISOString().split('T')[0],
      });
    }

    const isInsider = request.accessMode === 'insider';

    // Deep share context (outsider via a deep link). A directory reached
    // by a hop (not the shared path itself) needs dirs=1.
    const deep = request.deepShareParams;
    const seed = request.authSeed;
    const deepContext =
      !isInsider && deep && seed ? toDeepShareContext(deep, query.exp) : null;
    const dirPath = `/${reqPath.replace(/\/+$/u, '')}`;
    if (deepContext && !canListDirectory(deepContext, dirPath)) {
      throw new Unauthorized('Unauthorized');
    }

    const scopes = request.scopes ?? [];
    const visible = entryVisibility(scopes, roots);
    const countable = countVisibility(scopes, roots);
    // Temporary siblings are never listed, for any caller (Decision 118).
    const allEntries = (
      await fsp.readdir(resolved, { withFileTypes: true })
    ).filter((entry) => !hasTempSiblingName(entry.name));
    const entries = visible
      ? allEntries.filter((entry) => visible(resolved, entry))
      : allEntries;

    const listing = listingQuery(query);
    const batch = listing
      ? await listingBatch(
          resolved,
          entries,
          listing,
          getConfig().browse.sortCacheSeconds,
        )
      : null;
    const shown =
      batch?.entries ??
      entries.sort((a, b) => {
        if (a.isDirectory() && !b.isDirectory()) return -1;
        if (!a.isDirectory() && b.isDirectory()) return 1;
        return a.name.localeCompare(b.name);
      });

    const mapped = await Promise.all(
      shown.map((entry) =>
        mapDirectoryEntry(entry, resolved, {
          countable,
          modifiedAt: batch !== null,
        }),
      ),
    );
    const result =
      deepContext && seed
        ? mapped.map((entry) => ({
            ...entry,
            shareUrl: computeEntryLink(
              seed,
              dirPath,
              entry.name,
              entry.type === 'directory',
              deepContext,
            ),
          }))
        : mapped;

    const breadcrumbs = breadcrumbParts(resolved, roots);
    const matchedPath = request.authMatchedPath ?? null;
    const filteredBreadcrumbs = filterBreadcrumbsForOutsider(
      breadcrumbs,
      isInsider,
      matchedPath,
      true,
    );

    return ok({
      path: reqPath,
      entries: result,
      breadcrumbs: filteredBreadcrumbs,
      isInsider,
      ...(batch
        ? {
            ...(batch.nextCursor === undefined
              ? {}
              : { nextCursor: batch.nextCursor }),
            total: batch.total,
            extensions: batch.extensions,
          }
        : {}),
    });
  },
};
