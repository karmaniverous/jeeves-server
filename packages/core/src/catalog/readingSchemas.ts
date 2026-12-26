/**
 * Schemas of the reading additions for MCP clients: `fileContent`'s opt-in query fields (3.17: `binary: 'refuse'`, `maxBytes`, `links`, Decisions 49, 63, 75; 3.18: `startLine`, `lineCount` and `find`, Decisions 101, 111, 115), the resolved-link rows `links` returns, the rows `find` returns, and `downloadLink`'s response (Decisions 43, 47, 50). Pure.
 *
 * @remarks
 * Every field is optional and changes nothing when left out, so HTTP
 * callers of `fileContent` get today's reply (Decision 49). The MCP tool
 * fixes them (`mcpToolSettings` in `@karmaniverous/jeeves-server-mcp`).
 *
 * @packageDocumentation
 */

import { z } from 'zod';

/** Longest `find` text, in Unicode code points (Decisions 111, 115). */
export const FIND_MAX_CHARS = 1000;

/** Most matching lines one `find` reply lists (Decision 111). */
export const FIND_MAX_MATCHES = 50;

/** Longest `text` of one `find` match, in code points (Decisions 111, 115). */
export const FIND_TEXT_MAX_CHARS = 400;

/** A 1-based line number or a count of lines, as a query value. */
const lineNumber = () => z.coerce.number().int().positive().optional();

/** `fileContent` query fields an MCP client needs, beside `raw`. */
export const fileContentReadingQuerySchema = z.object({
  /**
   * `refuse`: a file that can't be returned as text answers 415
   * `SERVER_UNSUPPORTED_MEDIA` instead of 200 `type: 'image'`/`'binary'`.
   */
  binary: z
    .enum(['refuse'])
    .optional()
    .describe(
      "refuse: a file that can't be returned as text answers 415 SERVER_UNSUPPORTED_MEDIA (naming fileImage or downloadLink) instead of type image or binary.",
    ),
  /** Largest file returned, in bytes; larger is 413 `SERVER_TOO_LARGE`. */
  maxBytes: z.coerce
    .number()
    .int()
    .positive()
    .optional()
    .describe(
      'Largest file returned, in bytes; a larger one answers 413 SERVER_TOO_LARGE naming downloadLink.',
    ),
  /** `1`: a Markdown reply lists where its links lead (`links`). */
  links: z
    .string()
    .optional()
    .describe(
      "1: a Markdown reply adds links, each link in the document that leads to a path the caller may read, with that path's browse path and page URL.",
    ),
  /** First line of a ranged read, or of the window `find` searches. */
  startLine: lineNumber().describe(
    'First line to return (1-based): content is only those lines, with lineStart, lineEnd and totalLines, never rendered; maxBytes then limits the lines returned, not the file. With find: the first line searched.',
  ),
  /** Number of lines of a ranged read, or of the window `find` searches. */
  lineCount: lineNumber().describe(
    'How many lines to return from startLine (default: to the end of the file; startLine defaults to 1). With find: how many lines to search.',
  ),
  /** Literal text to search the file for, one line at a time. */
  find: z
    .string()
    .min(1)
    .refine((text) => !/[\r\n]/.test(text), {
      error: 'find matches within one line: it may not contain a line break.',
    })
    .refine((text) => Array.from(text).length <= FIND_MAX_CHARS, {
      error: `find is at most ${String(FIND_MAX_CHARS)} characters.`,
    })
    .optional()
    .describe(
      `Literal text to find (case-sensitive, no regular expressions, at most ${String(FIND_MAX_CHARS)} characters, no line break). The reply has no content: it lists up to ${String(FIND_MAX_MATCHES)} matching lines as matches ({ line, column, text, clipped }) with totalMatches and truncated; when truncated, pass nextStartLine back as startLine for the next ones (with lineCount, send lineEnd - nextStartLine + 1 as lineCount, to stay in the same lines).`,
    ),
});

/** One line `find` matched (Decisions 111, 115). */
export const fileContentMatchSchema = z.object({
  /** The line's number (1-based). */
  line: z.number(),
  /** Where the first match on the line starts (1-based, in code points). */
  column: z.number(),
  /**
   * The line, or the {@link FIND_TEXT_MAX_CHARS} code points of it around
   * the first match, without its line break.
   */
  text: z.string(),
  /** True when `text` is not the whole line. */
  clipped: z.boolean(),
});

/** One link of a Markdown document and where it leads (Decision 75). */
export const fileContentLinkSchema = z.object({
  /** The link target as written in the document. */
  href: z.string(),
  /** Browse path it leads to. */
  path: z.string(),
  /** Absolute page URL; left out when the server knows no public origin. */
  url: z.string().optional(),
});

/**
 * `downloadLink`'s `format`: which export the link downloads. Left out, the
 * file as it is.
 */
export const downloadFormatSchema = z
  .enum(['pdf', 'docx', 'zip', 'tar', 'svg', 'png', 'eps'])
  .optional()
  .describe(
    'Link this export instead of the file as it is: pdf or docx for a Markdown document; zip or tar for a folder; svg, png, pdf or eps for a diagram file (linkInfo lists what a path has). One of these that the path lacks answers 400 SERVER_EXPORT_UNSUPPORTED naming those it has.',
  );

/** `downloadLink` response: an expiring link to one download. */
export const downloadLinkResponseSchema = z.object({
  /**
   * Absolute URL: the file on the raw route, with `download=1`, or the export
   * asked for.
   */
  url: z.string(),
  /** Expiry (Unix milliseconds, as a string). */
  exp: z.string(),
});
