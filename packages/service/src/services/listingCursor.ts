/**
 * The opaque `browse` cursor (Decision 40): the last row of a batch (folder flag, sort key, name) plus the folder, sort, order and filters it was made under, as base64url JSON. A cursor that doesn't parse, or was made for another folder or under another sort or filter, is 400 `SERVER_INVALID_REQUEST`. Pure.
 *
 * @packageDocumentation
 */

import type { BrowseListingQuery } from '@karmaniverous/jeeves-server-core/catalog';
import { z } from 'zod';

import { InvalidRequest } from '../api/errors.js';
import type { ListingRow } from './listingOrder.js';

/** A decoded cursor. */
const cursorSchema = z.object({
  /** The folder, sort, order and filters it was made under ({@link listingFingerprint}). */
  q: z.string(),
  /** Whether the row is a folder. */
  d: z.boolean(),
  /** The row's sort key. */
  k: z.union([z.string(), z.number(), z.null()]),
  /** The row's name. */
  n: z.string(),
});

/**
 * What a cursor is bound to: the listing's sort, order and filters
 * (normalised, from `browse`'s query schema) and a token naming the folder.
 */
export type ListingView = Required<
  Pick<BrowseListingQuery, 'sort' | 'order' | 'name' | 'type'>
> & {
  /** A digest of the folder's path (never the path itself). */
  folder: string;
};

/**
 * One string naming a listing's folder, sort, order and filters.
 *
 * @param view - The view (normalised).
 * @returns The fingerprint.
 */
const listingFingerprint = (view: ListingView): string =>
  JSON.stringify([view.folder, view.sort, view.order, view.name, view.type]);

/**
 * Encode the cursor after `row` in a listing.
 *
 * @param row - The batch's last row.
 * @param view - The listing's sort, order and filters.
 * @returns The opaque cursor.
 */
export function encodeCursor(row: ListingRow, view: ListingView): string {
  const payload: z.infer<typeof cursorSchema> = {
    q: listingFingerprint(view),
    d: row.isDir,
    k: row.key,
    n: row.name,
  };
  return Buffer.from(JSON.stringify(payload)).toString('base64url');
}

/**
 * Decode a cursor made for the same listing.
 *
 * @param cursor - The opaque cursor.
 * @param view - The listing's sort, order and filters.
 * @returns The row it points after.
 * @throws InvalidRequest when it doesn't parse or belongs to another view.
 */
export function decodeCursor(cursor: string, view: ListingView): ListingRow {
  let parsed: z.infer<typeof cursorSchema>;
  try {
    parsed = cursorSchema.parse(
      JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')),
    );
  } catch {
    throw new InvalidRequest('Invalid cursor');
  }
  if (parsed.q !== listingFingerprint(view))
    throw new InvalidRequest(
      'The cursor was made for a different folder, sort, order or filter',
    );
  return { isDir: parsed.d, key: parsed.k, name: parsed.n };
}
