/**
 * The per-session state file the hooks keep (`<state folder>/<session_id>.json`): the gate, claims, reminders, acknowledged log offsets and failure counts.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { isoSchema } from './common.js';

const count = z.int().nonnegative();

/** One reminder group's count, and whether a search answered it. */
const reminderSchema = z.strictObject({
  /** Reminders given this session, at most 3. */
  count,
  /** A search came after a reminder, so the group gets no more. */
  answered: z.boolean(),
});

/** A shipped log: its path and the last acknowledged byte offset. */
const logStateSchema = z.strictObject({
  /** The absolute path Claude Code writes the log to. */
  path: z.string().min(1),
  /** Only moves forward. */
  acked: count,
});

/** The state file, version 1 (Claude plugin spec §4.13). */
export const stateFileSchema = z.strictObject({
  /**
   * The file's version, which grows only when the hooks must read it
   * differently.
   */
  v: z.literal(1),
  /** Claude Code's id for the session. */
  sessionId: z.string().min(1),
  /** When the session's first hook wrote the file (ISO). */
  createdAt: isoSchema,
  /**
   * When the file last changed (ISO), by the session's own hooks or by another
   * session catching its log up. Another session's failure notice leaves it as
   * it is.
   */
  updatedAt: isoSchema,
  /** The working directory at `SessionStart`. */
  cwd: z.string().min(1),
  /** The transcript gate, decided at `SessionStart`. */
  share: z.boolean(),
  /**
   * Once-per-session work, and which copy of the plugin claimed it: a session
   * can load more than one.
   */
  claims: z.strictObject({
    /**
     * The grounding note, the status check and the failure notice. Absent until
     * a copy claims them, which it does before doing them.
     */
    sessionStart: z
      .strictObject({
        /** The version of the copy that claimed it. */
        version: z.string().min(1),
        /** When it claimed it (ISO). */
        at: isoSchema,
      })
      .optional(),
  }),
  /** Claude has searched the instance this session. */
  searched: z.boolean(),
  /** A tool under the plugin's own name was seen (cloud). */
  ownNameSeen: z.boolean(),
  /** The search-first reminders given, by the kind of tool that prompts one. */
  reminders: z.strictObject({
    /** File searches: `Grep`, `Glob`, or `grep`, `rg` or `find` in a shell. */
    filesystem: reminderSchema,
    /** Web searches and fetches, and subagents. */
    web: reminderSchema,
  }),
  /** Keyed by agent id, or `main` for the session's own log. */
  logs: z.record(z.string().min(1), logStateSchema),
  /** Transcript sends that failed. */
  failures: z.strictObject({
    /** All of them this session. */
    count,
    /**
     * Those since the user was last told. Three make a notice, which sets it
     * back to 0.
     */
    sinceNotice: count,
    /** When the last one failed (ISO); null when none has. */
    lastAt: isoSchema.nullable(),
    /** The HTTP status of the last failed send, or why it had none. */
    lastStatus: z.union([z.int(), z.string().min(1)]).nullable(),
  }),
  /** `SessionEnd` ran. */
  endedAt: isoSchema.optional(),
});

/** The state file. */
export type StateFile = z.infer<typeof stateFileSchema>;
