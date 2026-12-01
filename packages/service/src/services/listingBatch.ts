/**
 * One batch of a folder listing (Decision 40): filters the visible entries by name and type, sorts them (folders first, then by name, size, modified or type), starts after the cursor and cuts the batch, and reports the matching total, the folder's extensions and the next cursor. Looks up sizes and times only when sorting by them; the caller looks up the batch's own details. Reads the file system only through {@link folderDetails}.
 *
 * @packageDocumentation
 */

import { createHash } from 'node:crypto';
import type fs from 'node:fs';
import path from 'node:path';

import type { BrowseListingQuery } from '@karmaniverous/jeeves-server-core/catalog';

import { pathKey } from '../util/pathKey.js';
import {
  decodeCursor,
  encodeCursor,
  type ListingView,
} from './listingCursor.js';
import { folderDetails } from './listingDetails.js';
import { compareRows, type ListingRow, startAfter } from './listingOrder.js';

/** A batch of a listing. */
export interface ListingBatch {
  /** The batch's entries, in order. */
  entries: fs.Dirent[];
  /** Cursor of the next batch; absent at the end. */
  nextCursor?: string;
  /** Entries matching the filters. */
  total: number;
  /** Extensions of the folder's visible files, sorted. */
  extensions: string[];
}

/** An entry's lower-case extension with its dot, or `''`. */
const extOf = (entry: fs.Dirent): string =>
  path.extname(entry.name).toLowerCase();

/**
 * The listing's folder, sort, order and filters, normalised (a type filter
 * naming an extension gains its dot and is lower-cased; an empty filter is
 * none; the folder is a digest of its path).
 *
 * @param query - The listing parameters.
 * @param dir - The folder's file system path.
 * @returns The view.
 */
export function listingView(
  query: BrowseListingQuery,
  dir: string,
): ListingView {
  const type = (query.type ?? '').trim().toLowerCase();
  return {
    folder: createHash('sha256')
      .update(pathKey(dir))
      .digest('base64url')
      .slice(0, 16),
    sort: query.sort ?? 'name',
    order: query.order ?? 'asc',
    name: (query.name ?? '').toLowerCase(),
    type:
      type === '' ||
      type === 'files' ||
      type === 'folders' ||
      type.startsWith('.')
        ? type
        : `.${type}`,
  };
}

/** Whether an entry passes the view's name and type filters. */
function matches(entry: fs.Dirent, view: ListingView): boolean {
  if (view.name !== '' && !entry.name.toLowerCase().includes(view.name))
    return false;
  if (view.type === '') return true;
  if (view.type === 'folders') return entry.isDirectory();
  if (entry.isDirectory()) return false;
  return view.type === 'files' || extOf(entry) === view.type;
}

/**
 * Cut one batch of a folder's visible entries.
 *
 * @param dir - The folder's file system path.
 * @param visible - Its entries the caller may see.
 * @param query - The listing parameters.
 * @param ttlSeconds - `browse.sortCacheSeconds`.
 * @returns The batch.
 * @throws InvalidRequest for a cursor of another view.
 */
export async function listingBatch(
  dir: string,
  visible: readonly fs.Dirent[],
  query: BrowseListingQuery,
  ttlSeconds: number,
): Promise<ListingBatch> {
  const view = listingView(query, dir);
  const { order } = view;
  const extensions = [
    ...new Set(
      visible
        .filter((e) => !e.isDirectory())
        .map(extOf)
        .filter(Boolean),
    ),
  ].sort();
  const matching = visible.filter((entry) => matches(entry, view));

  const details =
    view.sort === 'size' || view.sort === 'modified'
      ? await folderDetails(dir, matching, ttlSeconds)
      : null;
  const keyOf = (entry: fs.Dirent): ListingRow['key'] => {
    if (view.sort === 'type') return entry.isDirectory() ? '' : extOf(entry);
    const detail = details?.get(entry.name);
    if (!detail) return null;
    return view.sort === 'size' ? detail.size : detail.mtimeMs;
  };
  const rows = matching
    .map((entry) => ({
      entry,
      row: { name: entry.name, isDir: entry.isDirectory(), key: keyOf(entry) },
    }))
    .sort((a, b) => compareRows(a.row, b.row, order));

  const start =
    query.cursor === undefined
      ? 0
      : startAfter(
          rows.map((r) => r.row),
          decodeCursor(query.cursor, view),
          order,
        );
  const end = query.limit === undefined ? rows.length : start + query.limit;
  const batch = rows.slice(start, end);
  const last = batch.at(-1);
  return {
    entries: batch.map((r) => r.entry),
    ...(end < rows.length && last
      ? { nextCursor: encodeCursor(last.row, view) }
      : {}),
    total: rows.length,
    extensions,
  };
}
