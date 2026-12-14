/**
 * The file the drain writes for each record, `{ v, metadata, message }`: the log record (or a `jeeves-record`) as written, with who sent it, how they were known, and when the instance received it.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { copiedClientSchema, isoMillisSchema } from './common.js';

/** The filed envelope, version 1 (Claude plugin spec §4.13). */
export const filedEnvelopeSchema = z.strictObject({
  v: z.literal(1),
  metadata: z.strictObject({
    /** The session id, or the record's thread. */
    thread: z.string().min(1),
    agentId: z.string().min(1).nullable(),
    /** The folder the file is under. */
    participant: z.string().min(1),
    /** How `participant` was known: the chunk's email, the key's insider, or the record's insider. */
    participantRule: z.enum(['email', 'key', 'grant']),
    credential: z.strictObject({
      insider: z.string().min(1),
      via: z.enum(['mcpKey', 'grant']),
      keyVia: z.enum(['local', 'networkSecret']).optional(),
    }),
    client: copiedClientSchema.optional(),
    receivedAt: isoMillisSchema,
  }),
  /** The log record exactly as Claude Code wrote it (secrets masked), or the record Claude wrote. */
  message: z.record(z.string(), z.unknown()),
});

/** The filed envelope. */
export type FiledEnvelope = z.infer<typeof filedEnvelopeSchema>;
