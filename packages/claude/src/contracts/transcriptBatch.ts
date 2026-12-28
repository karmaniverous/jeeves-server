/**
 * What Claude sends of a conversation itself, where a claude.ai project's main chat shuts the hooks off and where they failed (server spec 3.23, Design 19): the plugin writes it into a file, and Claude calls `server_transcript` with it, copying it by hand. So it is short and plain, and the server takes it with small slips.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { isoMillisSchema } from './common.js';

/** The tool Claude sends with. */
export const TRANSCRIPT_TOOL = 'server_transcript';

/** One message, as the plugin writes it. */
const batchMessageSchema = z.strictObject({
  /** The log row's id: the instance files a message once by it. */
  id: z.uuid(),
  /** When it was said. */
  at: isoMillisSchema,
  /**
   * `user` for a person, `claude` for Claude, `other` for something else that
   * woke Claude, such as another session's message, and `unknown` for what
   * can't be told.
   */
  from: z.enum(['user', 'claude', 'other', 'unknown']),
  /** What was said. */
  text: z.string().min(1),
});

/** One message of a batch. */
export type BatchMessage = TranscriptBatch['messages'][number];

/** The arguments of one call, as the plugin writes them. */
export const transcriptBatchSchema = z.strictObject({
  /** The file's name, by which the hooks know what arrived. */
  part: z.string().min(1),
  /** Claude Code's id for the session. */
  session: z.string().min(1),
  /** The claude.ai project's id, as `server_sharing` gets it. */
  project: z.string().min(1).optional(),
  /** The session's folder. */
  cwd: z.string().min(1),
  /** What was said, in order. */
  messages: z.array(batchMessageSchema).min(1),
});

/** The arguments of one call. */
export type TranscriptBatch = z.infer<typeof transcriptBatchSchema>;

/** What the hooks read in `server_transcript`'s answer. */
export const transcriptStoredSchema = z.looseObject({
  /** The messages were taken. */
  stored: z.literal(true),
});
