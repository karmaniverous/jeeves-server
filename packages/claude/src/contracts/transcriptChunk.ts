/**
 * A transcript chunk (`jeeves.claude.transcript`, v1): the body a transcript hook posts to `/event`, with complete log lines between two byte offsets, or one fragment of a long line.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import {
  clientSchema,
  instancePluginNameSchema,
  keyViaSchema,
  utf8Bytes,
} from './common.js';

/** The event type of a transcript chunk. */
export const TRANSCRIPT_TYPE = 'jeeves.claude.transcript';

/** A chunk's serialised body stays under this many bytes. */
export const MAX_CHUNK_BYTES = 900 * 1024;

const offset = z.int().nonnegative();

/** One long log line sent in parts: which part, of how many. */
const partSchema = z
  .strictObject({
    /** Which part, counting from 0. */
    index: z.int().nonnegative(),
    /** How many parts the line was cut into. */
    of: z.int().min(2),
  })
  .refine(({ index, of }) => index < of, 'index is below of');

/** The fields of a chunk, before the cross-field rules. */
export const transcriptChunkFields = z.strictObject({
  /** What a drain route matches on. */
  type: z.literal(TRANSCRIPT_TYPE),
  /**
   * The chunk's version, which grows only when a drain must read it
   * differently.
   */
  v: z.literal(1),
  /** Claude Code's id for the session, also for a subagent's log. */
  sessionId: z.string().min(1),
  /** Null for the session's own log. */
  agentId: z.string().min(1).nullable(),
  /**
   * `CLAUDE_CODE_USER_EMAIL` in a cloud session; null elsewhere. The server
   * ignores it on a chunk sent with a pass, which names the person itself.
   */
  participant: z.string().min(1).nullable(),
  /** The session's working directory. */
  cwd: z.string().min(1),
  /**
   * The byte in the log where the first line starts. Every part of a long line
   * carries that line's, so a repeat has the same `offset` and the same
   * `part.index`.
   */
  offset,
  /** Exclusive. */
  endOffset: offset,
  /**
   * Complete JSONL lines without newlines, or one fragment with `part`. Only
   * the conversation (`conversationOf`): the offsets also count the lines left
   * out. Empty when the hook only reads the sharing setting.
   */
  lines: z.array(z.string()),
  /**
   * Which fragment of a long line `lines` holds; null when its lines are whole.
   */
  part: partSchema.nullable(),
  /** A claim the hook makes; kept in metadata only. */
  keyVia: keyViaSchema,
  /** The plugin that sends it: a claim, never used to decide access. */
  client: clientSchema.extend({
    /** Always an instance's own plugin, never `jeeves-skills`. */
    name: instancePluginNameSchema,
  }),
  /**
   * True on the last chunk of the session's own log, sent as the session ends.
   * No chunk has it when the log was already sent in full, and a subagent's
   * never does.
   */
  final: z.boolean(),
});

/** The fields the chunk rules read. */
type ChunkShape = z.ZodType<{
  offset: number;
  endOffset: number;
  part: unknown;
  lines: string[];
}>;

/**
 * Adds a chunk's rules other than size: `endOffset` is not below `offset`,
 * and a part carries one fragment. The hook's body and the drain's stdin
 * share them.
 *
 * @param schema - A schema with the chunk's fields.
 * @returns The schema with the rules.
 */
export const withChunkRules = <T extends ChunkShape>(schema: T) =>
  schema
    .refine(({ offset, endOffset }) => endOffset >= offset, {
      error: 'endOffset is not below offset',
      path: ['endOffset'],
    })
    .refine(({ part, lines }) => part === null || lines.length === 1, {
      error: 'a part carries one fragment',
      path: ['lines'],
    });

/** A transcript chunk (Claude plugin spec §4.7, §4.13). */
export const transcriptChunkSchema = withChunkRules(
  transcriptChunkFields,
).refine((chunk) => utf8Bytes(JSON.stringify(chunk)) < MAX_CHUNK_BYTES, {
  error: 'the body is under 900 KiB',
});

/** A transcript chunk. */
export type TranscriptChunk = z.infer<typeof transcriptChunkSchema>;
