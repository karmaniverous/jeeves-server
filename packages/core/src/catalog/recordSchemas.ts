/**
 * The schemas of `record` (plugin spec §4.10, §4.13; Decision 179): a record an insider files through the MCP endpoint, with a UUID they mint and reuse on a retry, a title, what was decided, rejected and checked, an optional body of at most 64 KiB, and the client that filed it; the answer names the route that took it, the record id and when the server first saw that id. They mirror the Claude plugin's contracts, which the service's tests hold them to. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

/** The largest record `body`, in UTF-8 bytes. */
export const MAX_RECORD_BODY_BYTES = 64 * 1024;

/** The client a record must come from: the skills plugin. */
export const RECORD_CLIENT_NAME = 'jeeves-skills';

/** A list of non-empty lines. */
const lines = z.array(z.string().min(1));

/** An ISO 8601 UTC time with milliseconds. */
const isoMillis = z.iso.datetime({ precision: 3 });

/** `record` body: strict, so an unknown field is refused, never dropped. */
export const recordBodySchema = z.strictObject({
  recordId: z
    .uuid()
    .describe('A UUID you mint for this record; send the same one on a retry.'),
  thread: z
    .string()
    .min(1)
    .describe('The session id, or an id you mint for a chat.'),
  title: z.string().min(1).max(200).describe('What was settled, in a line.'),
  decided: lines.describe('What was decided.'),
  rejected: lines.describe('What was considered and rejected.'),
  checked: lines.describe('What was checked, and holds.'),
  body: z
    .string()
    .refine(
      (body) => new TextEncoder().encode(body).length <= MAX_RECORD_BODY_BYTES,
      { error: 'at most 64 KiB' },
    )
    .optional()
    .describe('Markdown: the reasoning, at most 64 KiB.'),
  project: z.string().min(1).optional().describe('The project, if any.'),
  cwd: z.string().min(1).optional().describe('The working folder, if any.'),
  client: z
    .strictObject({
      name: z.literal(RECORD_CLIENT_NAME),
      version: z.string().min(1),
    })
    .describe('The client filing it: its name and version.'),
});

/** `record` response. */
export const recordResponseSchema = z.object({
  /** The route that took it, or null. */
  matched: z.string().nullable(),
  /** The record id. */
  recordId: z.uuid(),
  /** When the server first saw this record id (ISO, milliseconds). */
  receivedAt: isoMillis,
});

/** A `record` body. */
export type RecordBody = z.infer<typeof recordBodySchema>;

/** A `record` answer. */
export type RecordResponse = z.infer<typeof recordResponseSchema>;
