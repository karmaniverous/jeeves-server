/**
 * A transcript chunk (`jeeves.claude.transcript`, v1): the body a transcript hook posts to `/event`, with complete log lines between two byte offsets, or one fragment of a long line.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { clientSchema, utf8Bytes } from './common.js';

/** The event type of a transcript chunk. */
export const TRANSCRIPT_TYPE = 'jeeves.claude.transcript';

/** A chunk's serialised body stays under this many bytes. */
export const MAX_CHUNK_BYTES = 900 * 1024;

const offset = z.int().nonnegative();

/** One long log line sent in parts: which part, of how many. */
const partSchema = z
  .strictObject({ index: z.int().nonnegative(), of: z.int().min(2) })
  .refine(({ index, of }) => index < of, 'index is below of');

/** The fields of a chunk, before the cross-field rules. */
export const transcriptChunkFields = z.strictObject({
  type: z.literal(TRANSCRIPT_TYPE),
  v: z.literal(1),
  sessionId: z.string().min(1),
  /** Null for the session's own log. */
  agentId: z.string().min(1).nullable(),
  /** `CLAUDE_CODE_USER_EMAIL` in a cloud session; null elsewhere. */
  participant: z.string().min(1).nullable(),
  cwd: z.string().min(1),
  offset,
  /** Exclusive. */
  endOffset: offset,
  /** Complete JSONL lines without newlines, or one fragment with `part`. */
  lines: z.array(z.string()),
  part: partSchema.nullable(),
  /** A claim the hook makes; kept in metadata only. */
  keyVia: z.enum(['local', 'networkSecret']),
  client: clientSchema,
  final: z.boolean(),
});

/** A transcript chunk (Claude plugin spec §4.7, §4.13). */
export const transcriptChunkSchema = transcriptChunkFields
  .refine(({ offset, endOffset }) => endOffset >= offset, {
    error: 'endOffset is not below offset',
    path: ['endOffset'],
  })
  .refine(({ part, lines }) => part === null || lines.length === 1, {
    error: 'a part carries one fragment',
    path: ['lines'],
  })
  .refine((chunk) => utf8Bytes(JSON.stringify(chunk)) < MAX_CHUNK_BYTES, {
    error: 'the body is under 900 KiB',
  });

/** A transcript chunk. */
export type TranscriptChunk = z.infer<typeof transcriptChunkSchema>;
