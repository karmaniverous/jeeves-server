/**
 * Schemas of `fileEdit` (Decisions 93, 106, 110, 115; #358): ordered literal find-and-replace edits to a text file, all applied or none, answered with a unified diff. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { configNotLoadedField, sha256Hex } from './contentSchemas.js';

/**
 * `fileEdit`'s body ceiling in bytes (Decisions 53, 106): fixed, so no
 * config can raise it.
 */
export const FILE_EDIT_BODY_LIMIT = 1024 * 1024;

/**
 * Most edits one `fileEdit` call takes (Decision 121): fixed, as the body
 * ceiling is. Each edit searches the whole file while the call holds its
 * lock, so more answers 400 `SERVER_INVALID_REQUEST` naming the limit.
 */
export const FILE_EDIT_MAX_EDITS = 100;

/** Longest diff a `fileEdit` reply carries, in UTF-8 bytes (Decision 106). */
export const FILE_EDIT_DIFF_MAX_BYTES = 64 * 1024;

/** Half of a surrogate pair without its other half. */
const LONE_SURROGATE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/**
 * A text of whole characters. Half a surrogate pair can't be written as
 * UTF-8, and matching one would cut a character of the file in two, so
 * bytes outside the replaced span would change.
 */
const wholeText = () =>
  z.string().refine((text) => !LONE_SURROGATE.test(text), {
    error: 'The text has half of a surrogate pair: send whole characters.',
  });

/** One find-and-replace edit. */
export const fileEditEditSchema = z
  .object({
    /** The text to find, literally. */
    oldText: wholeText()
      .min(1)
      .describe(
        "Text to replace, exactly as it is in the file (literal, case-sensitive, no regular expressions; it may span lines). Matched as sent first; if that doesn't give count matches, again with its line breaks as the file's own.",
      ),
    /** The text to put in its place. */
    newText: wholeText().describe(
      'Text to put in its place (empty deletes). Its line breaks are written as the line ending at the match.',
    ),
    /** How many times `oldText` must match; every match is replaced. */
    count: z
      .number()
      .int()
      .positive()
      .optional()
      .describe(
        'How many times oldText must match in the text as the earlier edits left it (default 1); all of them are replaced. Any other number of matches fails the whole call.',
      ),
  })
  .refine((edit) => edit.oldText !== edit.newText, {
    error: 'newText is the same as oldText: the edit would change nothing.',
  });

/** `fileEdit` body. */
export const fileEditBodySchema = z.object({
  /** The edits, applied in order. */
  edits: z
    .array(fileEditEditSchema)
    .min(1)
    .describe(
      `Edits, applied in order, each to the text as the earlier ones left it, at most ${String(FILE_EDIT_MAX_EDITS)} in one call. All are applied or none: if one does not match exactly count times, nothing is written.`,
    ),
  /**
   * The `sha256` of the file as last read (`fileContent`): the edit is
   * refused with 409 when the file changed since. Required for an MCP key
   * (Decision 78).
   */
  expectedSha256: sha256Hex
    .optional()
    .describe(
      'sha256 of the file as you read it (fileContent, also with startLine or find): if the file changed since, nothing is written and the answer is 409 SERVER_CONFLICT (read again, then edit with the new hash). Required with an MCP key.',
    ),
  /** True: answer the diff and write nothing. */
  dryRun: z
    .boolean()
    .optional()
    .describe('true: write nothing and answer the diff the edits would make.'),
});

/** `fileEdit` response. */
export const fileEditResponseSchema = z.object({
  /** Browse path of the file (`/<root>/…`). */
  path: z.string(),
  /** Size of the edited text in bytes (UTF-8). */
  size: z.number(),
  /**
   * Hex SHA-256 of the edited text: the next `expectedSha256` once it is
   * written (with `dryRun`, of what would be written).
   */
  sha256: z.string(),
  /** Unified diff of the change, 3 lines of context. */
  diff: z.string(),
  /** True when `diff` was cut at {@link FILE_EDIT_DIFF_MAX_BYTES}. */
  diffTruncated: z.boolean(),
  /** True for a preview: nothing was written. Left out otherwise. */
  dryRun: z.literal(true).optional(),
  /** Set when the file is the server's config and can't be loaded. */
  config: configNotLoadedField,
});

/** `fileEdit` body, parsed. */
export type FileEditBody = z.infer<typeof fileEditBodySchema>;

/** One edit of a `fileEdit` body. */
export type FileEditEdit = z.infer<typeof fileEditEditSchema>;
