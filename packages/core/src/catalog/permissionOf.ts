/**
 * The permission level a catalog entry needs of a connected app (Decision 128): its `kind`, except for `sharing` and `transcript`, which any level may call (server spec 3.23, Designs 5 and 19): they concern only the caller's own transcripts. Pure.
 *
 * @packageDocumentation
 */

import type { Permission } from './grantSchemas.js';
import type { SERVER_CATALOG, ServerEntryName } from './serverCatalog.js';

/** Entries every level may call, whatever their `kind`. */
const ANY_LEVEL: ReadonlySet<ServerEntryName> = new Set([
  'sharing',
  'transcript',
]);

/**
 * The level an entry needs.
 *
 * @param entry - The entry.
 * @returns The lowest level that may call it.
 */
export const permissionOf = ({
  kind,
  name,
}: Pick<
  (typeof SERVER_CATALOG)['entries'][number],
  'kind' | 'name'
>): Permission => (ANY_LEVEL.has(name) ? 'read' : kind);
