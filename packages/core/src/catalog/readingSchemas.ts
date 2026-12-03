/**
 * Schemas of the 3.17 reading additions for MCP clients: `fileContent`'s opt-in query fields (`binary: 'refuse'`, `maxBytes`, `links`; Decisions 49, 63, 75), the resolved-link rows `links` returns, and `downloadLink`'s response (Decisions 43, 47, 50). Pure.
 *
 * @remarks
 * Every field is optional and changes nothing when left out, so HTTP
 * callers of `fileContent` get today's reply (Decision 49). The MCP tool
 * fixes them (`mcpToolSettings` in `@karmaniverous/jeeves-server-mcp`).
 *
 * @packageDocumentation
 */

import { z } from 'zod';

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

/** `downloadLink` response: an expiring single-file share link. */
export const downloadLinkResponseSchema = z.object({
  /** Absolute URL of the file on the raw route, with `download=1`. */
  url: z.string(),
  /** Expiry (Unix milliseconds, as a string). */
  exp: z.string(),
});
