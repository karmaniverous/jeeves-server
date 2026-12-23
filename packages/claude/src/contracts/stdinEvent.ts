/**
 * What a drain command reads on stdin: a transcript chunk or a record event, with the server's top-level `identity` and `receivedAt`, written after the route's map over anything the body set (server Decisions 171, 182).
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { isoMillisSchema } from './common.js';
import { identitySchema } from './identity.js';
import { recordEventSchema } from './record.js';
import { transcriptChunkFields, withChunkRules } from './transcriptChunk.js';

/** The fields the server stamps on every insider-route event. */
const stampSchema = {
  /**
   * Who sent the event. The server works it out from the credential; a sender
   * can't set it.
   */
  identity: identitySchema,
  /** When the server took the event. */
  receivedAt: isoMillisSchema,
};

/**
 * A transcript chunk as the drain receives it: the chunk's fields and the
 * stamp. No size rule (the server already took it).
 */
export const transcriptStdinSchema = withChunkRules(
  transcriptChunkFields.extend(stampSchema),
);

/** A record event as the drain receives it. */
export const recordStdinSchema = recordEventSchema.extend(stampSchema);

/**
 * An insider-route event on stdin, by `type`. A reader refuses a `type` or
 * `v` it doesn't know.
 */
export const stdinEventSchema = z.union([
  transcriptStdinSchema,
  recordStdinSchema,
]);

/** An insider-route event on stdin. */
export type StdinEvent = z.infer<typeof stdinEventSchema>;
