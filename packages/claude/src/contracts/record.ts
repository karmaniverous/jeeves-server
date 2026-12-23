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
  /** What was settled, in one line of at most 200 characters. */
  title: z.string().min(1).max(200),
  /** One decision per item; empty when there is none, never left out. */
  decided: z.array(z.string().min(1)),
  /** One rejected option per item; empty when there is none, never left out. */
  rejected: z.array(z.string().min(1)),
  /** One verified fact per item; empty when there is none, never left out. */
  checked: z.array(z.string().min(1)),
  /**
   * The reasoning in Markdown, at most 64 KiB as UTF-8. Left out when the lists
   * say it all.
   */
  body: z
    .string()
    .refine((body) => utf8Bytes(body) <= MAX_RECORD_BODY_BYTES, {
      error: 'at most 64 KiB',
    })
    .optional(),
  /** The project it belongs to. Left out when it belongs to none. */
  project: z.string().min(1).optional(),
  /** The session's working folder. Left out in a chat, which has none. */
  cwd: z.string().min(1).optional(),
  /** What files the record: a claim, never used to decide access. */
  client: clientSchema.extend({
    /** Always the skills plugin: nothing else files records. */
    name: z.literal(SKILLS_PLUGIN),
  }),
});

/** `server_record`'s input. */
export type RecordInput = z.infer<typeof recordInputSchema>;

/** The record event `server_record` enqueues, before the server stamps `identity`. */
export const recordEventSchema = recordInputSchema.extend({
  /** What a drain route matches on. */
  type: z.literal(RECORD_TYPE),
  /**
   * The event's version, which grows only when a drain must read it
   * differently.
   */
  v: z.literal(1),
  /** When the server first saw this `recordId`. */
  receivedAt: isoMillisSchema,
});

/** The record event. */
export type RecordEvent = z.infer<typeof recordEventSchema>;

/** `server_record`'s answer; on `matched: null` the record wasn't filed. */
export const recordAnswerSchema = z.strictObject({
  /**
   * The record route; null when the instance has none, so the record was not
   * filed.
   */
  matched: z.literal(DRAIN_ROUTES.record).nullable(),
  /** The id the caller sent. */
  recordId: z.uuid(),
  /**
   * When the server first saw that id. A retry within a day gets that time
   * back; a later one gets a new time.
   */
  receivedAt: isoMillisSchema,
});

/** `server_record`'s answer. */
export type RecordAnswer = z.infer<typeof recordAnswerSchema>;
