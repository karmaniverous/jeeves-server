/**
 * The permission level a catalog entry needs of a connected app (Decision 128): its `kind`, except for `sharing`, which any level may call (server spec 3.23, Design 5): it changes only the caller's own settings for their own transcripts. Pure.
 *
 * @packageDocumentation
 */

import type { Permission } from './grantSchemas.js';
import type { SERVER_CATALOG, ServerEntryName } from './serverCatalog.js';

/** What the level depends on. */
type Entry = Pick<(typeof SERVER_CATALOG)['entries'][number], 'kind' | 'name'>;

/** Entries every level may call, whatever their `kind`. */
const ANY_LEVEL: ReadonlySet<ServerEntryName> = new Set(['sharing']);

/**
 * The level an entry needs.
 *
 * @param entry - The entry.
 * @returns The lowest level that may call it.
 */
export const permissionOf = ({ kind, name }: Entry): Permission =>
  ANY_LEVEL.has(name) ? 'read' : kind;
