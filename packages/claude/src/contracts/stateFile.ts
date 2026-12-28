/**
 * The per-session state file the hooks keep (`<state folder>/<session_id>.json`): the gate, claims, reminders, acknowledged log offsets and failure counts.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { isoSchema } from './common.js';
import { passSchema } from './pass.js';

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

/**
 * How the session's transcript goes to the instance (server spec 3.23, Designs
 * 16 and 19). Loose: another copy of the plugin may keep more.
 */
const sendingSchema = z.looseObject({
  /**
   * The session began then (ISO) as a copy of another: the messages from
   * before are that session's to send, or not to.
   */
  since: isoSchema.optional(),
  /** From `server_sharing`'s last `on`, until it is traded or refused. */
  ticket: z
    .looseObject({
      /** What to trade. */
      ticket: z.string().min(1),
      /** When the instance gave it (ISO); it lasts ten minutes. */
      at: isoSchema,
    })
    .optional(),
  /**
   * What the session sends with. One that ended or was refused stays, with its
   * end in the past: a session that had a pass never goes back to a key.
   */
  pass: passSchema.optional(),
  /**
   * Sharing was off when the hooks last heard. What is said meanwhile is never
   * sent: at the next `on` the log goes on from its end.
   */
  paused: z.boolean().optional(),
  /**
   * How far a line too long for one chunk has got: the next send goes on with
   * the part after, as long as the line is cut the same way.
   */
  part: z
    .looseObject({
      /** The line and how it is cut. */
      key: z.string().min(1),
      /** How many of its parts arrived. */
      sent: count,
    })
    .optional(),
  /** How many uploads by the hooks failed in a row: Claude then sends. */
  failing: count.optional(),
  /** The person was told that they did, and to check the network. */
  networkTold: z.boolean().optional(),
  /** The project the session is of, as `server_sharing` got it. */
  project: z.string().min(1).optional(),
  /**
   * The id of the claude.ai project whose main chat this is: its environment can
   * be one whose network nobody can open, which leaves it to Claude to send.
   */
  mainChat: z.string().min(1).optional(),
  /** What the last turn's end wrote for Claude to send. */
  outbox: z
    .looseObject({
      /** Its files, in order. */
      files: z.array(
        z.looseObject({
          /** Its name. */
          file: z.string().min(1),
          /** How far the log is there with it and those before. */
          end: count,
          /** The instance took it. */
          sent: z.boolean().optional(),
        }),
      ),
      /** How far the log was there then. */
      from: count,
      /** How far the log was read. */
      read: count,
      /** How many turns in a row before it got no further. */
      failed: count,
    })
    .optional(),
  /** When Claude was last asked for a new ticket (ISO). */
  askedAt: isoSchema.optional(),
});

/** How the session's transcript goes to the instance. */
export type Sending = z.infer<typeof sendingSchema>;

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
  /**
   * This machine's own settings allow it with a key, decided at
   * `SessionStart`.
   */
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
  /**
   * `main` is the session's own log. Files of plugins before 3.23.0 also hold
   * subagents' logs, by agent id; nothing reads those any more.
   */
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
  /** Absent until `server_sharing` said something of the session. */
  sending: sendingSchema.optional(),
  /** `SessionEnd` ran. */
  endedAt: isoSchema.optional(),
});

/** The state file. */
export type StateFile = z.infer<typeof stateFileSchema>;
