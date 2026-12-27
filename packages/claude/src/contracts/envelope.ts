/**
 * The file the drain writes for each record, `{ v, metadata, message }`: the log record (or a `jeeves-record`) as written, with who sent it, how they were known, and when the instance received it.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { copiedClientSchema, isoMillisSchema, keyViaSchema } from './common.js';

/** The filed envelope, version 1 (Claude plugin spec §4.13). */
export const filedEnvelopeSchema = z.strictObject({
  /** The envelope's version, which grows only when a reader must change. */
  v: z.literal(1),
  /** Where the message came from, as the server knew it. */
  metadata: z.strictObject({
    /** The session id, or the record's thread. */
    thread: z.string().min(1),
    /**
     * The subagent whose log it is; null for the session's own log, and for a
     * record.
     */
    agentId: z.string().min(1).nullable(),
    /** The folder the file is under. */
    participant: z.string().min(1),
    /**
     * How `participant` was known: the chunk's email, the key's insider, or the
     * insider who connected the app (a record's, or a pass's).
     */
    participantRule: z.enum(['email', 'key', 'grant']),
    /** What the sender signed in with. */
    credential: z.strictObject({
      /**
       * The insider the credential belongs to. In a cloud session this can be
       * someone other than `participant`.
       */
      insider: z.string().min(1),
      /**
       * An insider's MCP key, or an app they connected. For a pass, the one it
       * came from.
       */
      via: z.enum(['mcpKey', 'grant']),
      /**
       * Where the hook got the key: set on the user's machine, or a cloud
       * environment's secret, or a pass. Absent for a record.
       */
      keyVia: keyViaSchema.optional(),
    }),
    /**
     * The client that sent it, as it named itself. Absent when it sent none the
     * server could copy.
     */
    client: copiedClientSchema.optional(),
    /** When the server took the event. */
    receivedAt: isoMillisSchema,
  }),
  /** The log record exactly as Claude Code wrote it (secrets masked), or the record Claude wrote. */
  message: z.record(z.string(), z.unknown()),
});

/** The filed envelope. */
export type FiledEnvelope = z.infer<typeof filedEnvelopeSchema>;
