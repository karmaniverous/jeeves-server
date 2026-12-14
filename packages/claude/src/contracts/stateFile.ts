/**
 * The per-session state file the hooks keep (`<state folder>/<session_id>.json`): the gate, claims, reminders, acknowledged log offsets and failure counts.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { isoSchema } from './common.js';

const count = z.int().nonnegative();

/** One reminder group's count, and whether a search answered it. */
const reminderSchema = z.strictObject({ count, answered: z.boolean() });

/** A shipped log: its path and the last acknowledged byte offset. */
const logStateSchema = z.strictObject({
  path: z.string().min(1),
  /** Only moves forward. */
  acked: count,
});

/** The state file, version 1 (Claude plugin spec §4.13). */
export const stateFileSchema = z.strictObject({
  v: z.literal(1),
  sessionId: z.string().min(1),
  createdAt: isoSchema,
  updatedAt: isoSchema,
  /** The working directory at `SessionStart`. */
  cwd: z.string().min(1),
  /** The transcript gate, decided at `SessionStart`. */
  share: z.boolean(),
  claims: z.strictObject({
    sessionStart: z
      .strictObject({ version: z.string().min(1), at: isoSchema })
      .optional(),
  }),
  searched: z.boolean(),
  /** A tool under the plugin's own name was seen (cloud). */
  ownNameSeen: z.boolean(),
  reminders: z.strictObject({
    filesystem: reminderSchema,
    web: reminderSchema,
  }),
  /** Keyed by agent id, or `main` for the session's own log. */
  logs: z.record(z.string().min(1), logStateSchema),
  failures: z.strictObject({
    count,
    sinceNotice: count,
    lastAt: isoSchema.nullable(),
    /** The HTTP status of the last failed send, or why it had none. */
    lastStatus: z.union([z.int(), z.string().min(1)]).nullable(),
  }),
  /** `SessionEnd` ran. */
  endedAt: isoSchema.optional(),
});

/** The state file. */
export type StateFile = z.infer<typeof stateFileSchema>;
