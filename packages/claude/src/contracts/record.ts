/**
 * `server_record`: its input (what Claude settled in a conversation), the `jeeves.claude.record` event it posts, and its answer. A retry with the same `recordId` within a day gets the same `receivedAt`.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { DRAIN_ROUTES } from './acknowledgement.js';
import {
  clientSchema,
  isoMillisSchema,
  SKILLS_PLUGIN,
  utf8Bytes,
} from './common.js';

/** The event type of a record. */
export const RECORD_TYPE = 'jeeves.claude.record';

/** A record's Markdown body is at most this many bytes. */
export const MAX_RECORD_BODY_BYTES = 64 * 1024;

/** `server_record`'s input (Claude plugin spec §4.13). */
export const recordInputSchema = z.strictObject({
  /** A UUID the skill mints, reused on a retry. */
  recordId: z.uuid(),
  /** The session id, or the id minted in chat. */
  thread: z.string().min(1),
  title: z.string().min(1).max(200),
  decided: z.array(z.string().min(1)),
  rejected: z.array(z.string().min(1)),
  checked: z.array(z.string().min(1)),
  body: z
    .string()
    .refine((body) => utf8Bytes(body) <= MAX_RECORD_BODY_BYTES, {
      error: 'at most 64 KiB',
    })
    .optional(),
  project: z.string().min(1).optional(),
  cwd: z.string().min(1).optional(),
  client: clientSchema.extend({ name: z.literal(SKILLS_PLUGIN) }),
});

/** `server_record`'s input. */
export type RecordInput = z.infer<typeof recordInputSchema>;

/** The record event `server_record` enqueues, before the server stamps `identity`. */
export const recordEventSchema = recordInputSchema.extend({
  type: z.literal(RECORD_TYPE),
  v: z.literal(1),
  /** When the server first saw this `recordId`. */
  receivedAt: isoMillisSchema,
});

/** The record event. */
export type RecordEvent = z.infer<typeof recordEventSchema>;

/** `server_record`'s answer; on `matched: null` the record wasn't filed. */
export const recordAnswerSchema = z.strictObject({
  matched: z.literal(DRAIN_ROUTES.record).nullable(),
  recordId: z.uuid(),
  receivedAt: isoMillisSchema,
});

/** `server_record`'s answer. */
export type RecordAnswer = z.infer<typeof recordAnswerSchema>;
