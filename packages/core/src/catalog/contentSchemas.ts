/**
 * Response and request schemas of the content entries (drives, browse, file content, write and mutate, link info, export cache clear, public content), describing what the service's handlers send. Pure.
 *
 * @remarks
 * Field order follows the handlers' output: with strict response
 * validation the service sends the parsed value, so a schema's key order is
 * the body's key order. Fields are plain strings (no formats) because they
 * carry paths, dates and names exactly as the handlers build them.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { browseBatchFieldsSchema } from './browseSchemas.js';
import {
  fileContentLinkSchema,
  fileContentMatchSchema,
  fileContentReadingQuerySchema,
} from './readingSchemas.js';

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
  ...browseBatchFieldsSchema.shape,
});

/** `browse` response: file metadata or a directory listing. */
export const browseResponseSchema = z.union([
  fileMetadataSchema,
  directoryListingSchema,
]);

/** One heading of a rendered Markdown document. */
export const headingSchema = z.object({
  /** Heading level (1-6). */
  level: z.number(),
  /** Heading text. */
  text: z.string(),
  /** Anchor slug. */
  slug: z.string(),
});

/**
 * `fileContent` response. One shape for every file type: `type` says which
 * fields are present.
 */
export const fileContentResponseSchema = z.object({
  /** How the file is shown. */
  type: z.enum([
    'markdown',
    'mermaid',
    'plantuml',
    'svg',
    'csv',
    'text',
    'image',
    'binary',
  ]),
  /** File text (Markdown, diagram, SVG, CSV and text files). */
  content: z.string().optional(),
  /**
   * Rendered HTML, sanitized (Decision 54): Markdown, CSV, a diagram's SVG
   * (null when it could not be rendered) and an SVG file's SVG (Decision
   * 62). Not sent with `raw`.
   */
  html: z.string().nullable().optional(),
  /** Heading outline of rendered Markdown. */
  headings: z.array(headingSchema).optional(),
  /** Size in bytes (binary files). */
  size: z.number().optional(),
  /** File name. */
  fileName: z.string(),
  /** Breadcrumbs (outsiders see only those inside their share). */
  breadcrumbs: z.array(breadcrumbSchema),
  /** Whether the caller is an insider. */
  isInsider: z.boolean(),
  /** Modification time (Unix ms) of rendered Markdown. */
  mtime: z.number().optional(),
  /** Format jeeves-watcher rendered the file as (watcher-rendered files). */
  renderAs: z.string().optional(),
  /** Watcher rules that matched (watcher-rendered files). */
  matchedRules: z.array(z.string()).optional(),
  /**
   * Document title (#262): a Markdown document's front matter `title`, else
   * the file name. `fileContent` always sends it; `publicContent` doesn't.
   */
  title: z.string().optional(),
  /**
   * With `links=1`, Markdown only: the document's links that lead to a
   * path the caller may read (Decision 75).
   */
  links: z.array(fileContentLinkSchema).optional(),
  /**
   * Hex SHA-256 of the file's bytes on disk, with every reply that carries
   * `content` (Decision 78): send it back as `fileWrite`'s
   * `expectedSha256`.
   */
  sha256: z.string().optional(),
  /**
   * With `startLine`, `lineCount` or `find` (Decisions 101, 115): the first
   * line returned or searched (1-based).
   */
  lineStart: z.number().optional(),
  /** The last line returned or searched; `lineStart - 1` when there is none. */
  lineEnd: z.number().optional(),
  /** Lines in the whole file; a final line break ends the last line. */
  totalLines: z.number().optional(),
  /** With `find`: the matching lines, at most `FIND_MAX_MATCHES`. */
  matches: z.array(fileContentMatchSchema).optional(),
  /** With `find`: matching lines in the lines searched, listed or not. */
  totalMatches: z.number().optional(),
  /** With `find`: true when `matches` leaves matching lines out. */
  truncated: z.boolean().optional(),
  /** With a truncated `find`: the `startLine` that continues the search. */
  nextStartLine: z.number().optional(),
});

/** `fileContent` query, beside the share parameters. */
export const fileContentQuerySchema = z.object({
  /** `1`: send the file text without rendering it. */
  raw: z
    .string()
    .optional()
    .describe('1: return the source without rendering it.'),
  /** `1`: render embedded diagrams into the HTML. */
  render_diagrams: z
    .string()
    .optional()
    .describe('1: render embedded diagrams into the HTML.'),
  ...fileContentReadingQuerySchema.shape,
});

/** A hex SHA-256 digest. */
export const sha256Hex = z
  .string()
  .regex(/^[0-9a-fA-F]{64}$/, 'a hex SHA-256 digest');

/** `fileWrite` body. */
export const fileWriteBodySchema = z.object({
  /** New file content. */
  content: z.string().describe('New file content'),
  /**
   * The `sha256` of the file as last read (`fileContent`): the write is
   * refused with 409 when the file changed since (Decision 78). Required
   * for an MCP key, and from everyone for the server's config file.
   */
  expectedSha256: sha256Hex
    .optional()
    .describe(
      'sha256 of the file as you read it (fileContent): if the file changed since, nothing is written and the answer is 409 SERVER_CONFLICT (read it again, reapply your change, write with the new hash). Required with an MCP key, and from everyone for the config file of the server itself.',
    ),
});

/**
 * What a write to the server's own config file answers when the file, as
 * written, can't be loaded.
 */
export const configNotLoadedSchema = z.object({
  /** Always false: a config that loads is not reported. */
  loaded: z.literal(false),
  /** What is wrong with it. */
  error: z.string(),
});

/** {@link configNotLoadedSchema}, parsed. */
export type ConfigNotLoaded = z.infer<typeof configNotLoadedSchema>;

/** The `config` field of the replies to a write. */
export const configNotLoadedField = configNotLoadedSchema
  .optional()
  .describe(
    "Only when the file is the server's own config and, as written, can't be loaded: the file is written, the running server keeps its settings, and error says why. Repair it before the server restarts.",
  );

/** `fileWrite` response. */
export const fileWriteResponseSchema = z.object({
  /** Always true. */
  ok: z.literal(true),
  /**
   * Browse path of the file written (`/<root>/…`); 3.16 sent its file
   * system path (T30, #351 finding 30).
   */
  path: z.string(),
  /** Bytes written (UTF-8). */
  size: z.number(),
  /** Hex SHA-256 of the bytes written: the next write's `expectedSha256`. */
  sha256: z.string().optional(),
  /** Set when the file is the server's config and can't be loaded. */
  config: configNotLoadedField,
});

/** `{ ok: true }`. */
export const okResponseSchema = z.object({
  /** Always true. */
  ok: z.literal(true),
});

/**
 * `fileMutate` response. Both hashes are taken under the lock the change was
 * made under, so nothing else changed the file between them.
 */
export const fileMutateResponseSchema = okResponseSchema.extend({
  /**
   * Hex SHA-256 of the file as the change found it. It isn't the one the
   * caller read when someone changed another part of the file since.
   */
  previousSha256: z.string().optional(),
  /** Hex SHA-256 of the file as the change left it. */
  sha256: z.string().optional(),
});

/** One available export of a path. */
export const exportLinkSchema = z.object({
  /** Export format (`pdf`, `docx`, `zip`, `svg`, ...). */
  format: z.string(),
  /** Export URL (server-relative). */
  url: z.string(),
});

/** `linkInfo` response; only `exists` when the path doesn't exist. */
export const linkInfoResponseSchema = z.object({
  /** Whether the path exists. */
  exists: z.boolean(),
  /** Whether it is a directory. */
  isDirectory: z.boolean().optional(),
  /** Page URL (server-relative). */
  pageUrl: z.string().optional(),
  /** Raw file URL (server-relative); null for directories. */
  rawUrl: z.string().nullable().optional(),
  /** Raw URL that always downloads (`?download=1`); null for directories. */
  downloadUrl: z.string().nullable().optional(),
  /** Available exports. */
  exportLinks: z.array(exportLinkSchema).optional(),
});

/** `exportCacheClear` response. */
export const exportCacheClearResponseSchema = z.object({
  /** Entries removed. */
  cleared: z.object({
    /** Cached PDF/DOCX exports removed. */
    exports: z.number(),
    /** Cached diagram renders removed. */
    diagrams: z.number(),
  }),
});
