/**
 * The order of a folder listing's rows (Decision 40): folders before files in every order, then the sort key (nulls first), then the name, all reversed for `desc` except the folders-first rule. One comparator orders the rows and places a cursor between them, so batches never skip or repeat a row. Pure.
 *
 * @packageDocumentation
 */

import type { BrowseListingQuery } from '@karmaniverous/jeeves-server-core/catalog';

/** A sort key: a name or extension, a size or time, or none. */
export type SortKey = string | number | null;

/** One row of a listing as the order sees it. */
export interface ListingRow {
  /** Entry name (unique within the folder). */
  name: string;
  /** Whether it is a folder. */
  isDir: boolean;
  /** Its sort key. */
  key: SortKey;
}

/** The sort order. */
export type ListingOrder = NonNullable<BrowseListingQuery['order']>;

/**
 * Compare two strings: locale order, then code units, so distinct strings
 * never compare equal.
 */
const compareText = (a: string, b: string): number =>
  a.localeCompare(b) || (a < b ? -1 : a > b ? 1 : 0);

/** Compare two sort keys: null first, numbers by value, text as text. */
function compareKeys(a: SortKey, b: SortKey): number {
  if (a === null || b === null) return a === null ? (b === null ? 0 : -1) : 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return compareText(String(a), String(b));
}

/**
 * Compare two rows in a listing's order.
 *
 * @param a - A row.
 * @param b - Another row.
 * @param order - The sort order.
 * @returns Negative when `a` comes first, positive when `b` does, 0 only
 *   for the same row.
 */
export function compareRows(
  a: ListingRow,
  b: ListingRow,
  order: ListingOrder,
): number {
  if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
  const byKeyThenName =
    compareKeys(a.key, b.key) || compareText(a.name, b.name);
  return order === 'desc' ? -byKeyThenName : byKeyThenName;
}

/**
 * Where a batch starts: the index of the first row after `cursor` in the
 * sorted rows (their length when none is).
 *
 * @param rows - The rows, sorted by {@link compareRows}.
 * @param cursor - The last row of the previous batch.
 * @param order - The sort order.
 * @returns The start index.
 */
export function startAfter(
  rows: readonly ListingRow[],
  cursor: ListingRow,
  order: ListingOrder,
): number {
  const index = rows.findIndex((row) => compareRows(row, cursor, order) > 0);
  return index === -1 ? rows.length : index;
}
