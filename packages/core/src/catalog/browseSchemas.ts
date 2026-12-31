/**
 * The replies of `drives` and `browse`, and `browse`'s listing parameters (Decision 40): sort, order, name and type filters, batch size and cursor in the query, and the batch fields a listing gains when any of them is sent. Without them `browse` answers exactly as before. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { levelField } from './accessLevelSchemas.js';

/** The most entries one `browse` batch returns. */
export const BROWSE_LIMIT_MAX = 500;

/** What a listing sorts by. */
export const browseSortSchema = z.enum(['name', 'size', 'modified', 'type']);

/** A listing's sort order. */
export const browseOrderSchema = z.enum(['asc', 'desc']);

/** What a listing can sort by, as plain values (for clients). */
export const BROWSE_SORTS = browseSortSchema.options;

/** A listing's sort orders, as plain values (for clients). */
export const BROWSE_ORDERS = browseOrderSchema.options;

/**
 * A `browse` type filter as the server reads it: lower case, an extension
 * with its dot (`md`, `MD` and `.md` are one filter), `files` and
 * `folders` as they are, blank as none (`''`). The server and the web
 * client normalise by this one rule (T30, #351 finding 18).
 *
 * @param raw - The filter as given.
 * @returns The filter.
 */
export function normalBrowseType(raw: string): string {
  const type = raw.trim().toLowerCase();
  return type === '' ||
    type === 'files' ||
    type === 'folders' ||
    type.startsWith('.')
    ? type
    : `.${type}`;
}

/** The listing parameters of `browse`'s query (all optional). */
export const browseListingQuerySchema = z.object({
  /** Sort key (default `name`). */
  sort: browseSortSchema
    .optional()
    .describe(
      'Sort by name, size, modified or type (default name). Folders always come before files.',
    ),
  /** Sort order (default `asc`). */
  order: browseOrderSchema
    .optional()
    .describe('Sort order: asc or desc (default asc).'),
  /** Name filter: contains, case-insensitive. */
  name: z
    .string()
    .optional()
    .describe('Keep entries whose name contains this text (case-insensitive).'),
  /** Type filter: an extension, `files` or `folders`. */
  type: z
    .string()
    .optional()
    .describe(
      'Keep only folders ("folders"), only files ("files"), or files with this extension (e.g. "md" or ".md").',
    ),
  /** Batch size; absent means every entry. */
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(BROWSE_LIMIT_MAX)
    .optional()
    .describe(
      `Entries per batch (1-${String(BROWSE_LIMIT_MAX)}); absent returns every entry.`,
    ),
  /** Where the previous batch ended (its `nextCursor`). */
  cursor: z
    .string()
    .optional()
    .describe(
      'The nextCursor of the previous batch, to continue after it. Only valid with the same sort, order and filters.',
    ),
});

/** `browse`'s listing parameters. */
export type BrowseListingQuery = z.infer<typeof browseListingQuerySchema>;

/** The fields a directory listing gains when listing parameters are sent. */
export const browseBatchFieldsSchema = z.object({
  /** Cursor of the next batch; absent at the end. */
  nextCursor: z
    .string()
    .optional()
    .describe('Pass as cursor to get the next batch; absent at the end.'),
  /** Entries matching the filters (hidden entries are never counted). */
  total: z
    .number()
    .optional()
    .describe('Entries matching the filters, across every batch.'),
  /** Extensions present among the folder's files, for the type filter. */
  extensions: z
    .array(z.string())
    .optional()
    .describe('Extensions present among the files of the folder (sorted).'),
});

/** One breadcrumb of a file or directory view. */
export const breadcrumbSchema = z.object({
  /** Display label (a root's label or a path segment). */
  label: z.string(),
  /** Browse path of the crumb. */
  path: z.string(),
});

/** One `drives` row: a configured root. */
export const driveSchema = z.object({
  /** Root id, the first segment of every browse path below it. */
  letter: z.string(),
  /** Root label (its filesystem path, or the configured label). */
  label: z.string(),
  /** What the caller may do in it; only with levels in their scopes. */
  level: levelField,
});

/** `drives` response: the roots the caller may navigate into. */
export const drivesResponseSchema = z.array(driveSchema);

/** One entry of a directory listing. */
export const directoryEntrySchema = z.object({
  /** File or directory name. */
  name: z.string(),
  /** Entry type. */
  type: z.enum(['directory', 'file']),
  /** Lowercase extension with its dot, or empty. */
  ext: z.string(),
  /** File size in bytes; null for directories. */
  size: z.number().nullable(),
  /** Modification date (`YYYY-MM-DD`), or null when unreadable. */
  mtime: z.string().nullable(),
  /**
   * Full modification time (ISO 8601), or null when unreadable; sent only
   * when listing parameters are (Decision 40).
   */
  modifiedAt: z.string().nullable().optional(),
  /** Number of children of a directory; null for files. */
  itemCount: z.number().nullable(),
  /**
   * Deep-share listings only: the entry's own share URL, or null when it
   * may not be opened.
   */
  shareUrl: z.string().nullable().optional(),
  /** What the caller may do with it; only with levels in their scopes. */
  level: levelField,
});

/** `browse` response for a file: its metadata. */
export const fileMetadataSchema = z.object({
  /** Always `file`. */
  type: z.literal('file'),
  /** The browse path asked for. */
  path: z.string(),
  /** Lowercase extension with its dot, or empty. */
  ext: z.string(),
  /** Size in bytes. */
  size: z.number(),
  /** Modification date (`YYYY-MM-DD`). */
  mtime: z.string(),
});

/** `browse` response for a directory: its listing. */
export const directoryListingSchema = z.object({
  /** The browse path asked for. */
  path: z.string(),
  /** Entries the caller may see, directories first. */
  entries: z.array(directoryEntrySchema),
  /** Breadcrumbs (outsiders see only those inside their share). */
  breadcrumbs: z.array(breadcrumbSchema),
  /** Whether the caller is an insider. */
  isInsider: z.boolean(),
  /** What the caller may do in the folder; only with levels in their scopes. */
  level: levelField,
  ...browseBatchFieldsSchema.shape,
});

/** `browse` response: file metadata or a directory listing. */
export const browseResponseSchema = z.union([
  fileMetadataSchema,
  directoryListingSchema,
]);
