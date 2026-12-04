/**
 * A folder listing's sort and filters as the page URL carries them (Decision 40): `sort`, `order`, `name` and `type` query parameters, read leniently (an unknown value is no value), written back beside the page's other parameters, and the sort a column header click asks for. Pure.
 */

import {
  BROWSE_ORDERS,
  BROWSE_SORTS,
  type ServerInput,
} from '@karmaniverous/jeeves-server-sdk';

type BrowseInput = ServerInput<'browse'>;

/** What a listing sorts by. */
export type ListingSort = NonNullable<BrowseInput['sort']>;

/** A listing's sort order. */
export type ListingOrder = NonNullable<BrowseInput['order']>;

/** A listing's sort and filters (absent: the server's default). */
export interface ListingParams {
  sort?: ListingSort;
  order?: ListingOrder;
  name?: string;
  type?: string;
}

/** Entries per batch the web UI asks for. */
export const LISTING_BATCH = 100;

/** The URL parameters a listing owns. */
const KEYS = ['sort', 'order', 'name', 'type'] as const;

/** The sorts the server takes, as strings to test URL values against. */
const SORTS: readonly string[] = BROWSE_SORTS;

/**
 * A type filter as the server reads it: lower case, an extension with its
 * dot (`md`, `MD` and `.md` are one filter), `files` and `folders` as is.
 */
function normalType(raw: string): string {
  const type = raw.trim().toLowerCase();
  return type === '' ||
    type === 'files' ||
    type === 'folders' ||
    type.startsWith('.')
    ? type
    : `.${type}`;
}
/** The orders the server takes, as strings to test URL values against. */
const ORDERS: readonly string[] = BROWSE_ORDERS;

/**
 * The listing parameters a page URL carries.
 *
 * @param search - The page's query.
 * @returns Its sort and filters (the type filter normalised); unknown or
 *   empty values left out.
 */
export function listingParamsOf(search: URLSearchParams): ListingParams {
  const sort = search.get('sort') ?? '';
  const order = search.get('order') ?? '';
  const name = search.get('name') ?? '';
  const type = normalType(search.get('type') ?? '');
  return {
    ...(SORTS.includes(sort) ? { sort: sort as ListingSort } : {}),
    ...(ORDERS.includes(order) ? { order: order as ListingOrder } : {}),
    ...(name ? { name } : {}),
    ...(type ? { type } : {}),
  };
}

/**
 * A page query with the listing parameters replaced.
 *
 * @param search - The page's query (its other parameters are kept).
 * @param params - The new sort and filters.
 * @returns The new query.
 */
export function withListingParams(
  search: URLSearchParams,
  params: ListingParams,
): URLSearchParams {
  const next = new URLSearchParams(search);
  for (const key of KEYS) {
    const value = params[key];
    if (value) next.set(key, value);
    else next.delete(key);
  }
  return next;
}

/** One string naming a listing's sort and filters (equal views, equal keys). */
export const listingKey = (params: ListingParams): string =>
  JSON.stringify(KEYS.map((key) => params[key] ?? ''));

/**
 * The sort a click on a column header asks for: the other order of the
 * current column, or the new column ascending.
 *
 * @param params - The current sort and filters.
 * @param column - The clicked column.
 * @returns The new sort and filters.
 */
export function sortedBy(
  params: ListingParams,
  column: ListingSort,
): ListingParams {
  const current = params.sort ?? 'name';
  const order =
    current === column && (params.order ?? 'asc') === 'asc' ? 'desc' : 'asc';
  return { ...params, sort: column, order };
}
