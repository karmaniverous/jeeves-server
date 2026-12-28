/**
 * Fixtures for the state file the hooks keep.
 *
 * @packageDocumentation
 */

import type { StateFile } from '../index.js';
import { AGENT_ID, PROJECT, SESSION_ID } from './values.js';

const state = {
  /** The current version. */
  v: 1,
  /** Claude Code's id for the session. */
  sessionId: SESSION_ID,
  /** When the session's first hook ran. */
  createdAt: '2026-12-14T05:20:00.000Z',
  /** When one of the session's hooks last changed the file. */
  updatedAt: '2026-12-14T05:29:59.500Z',
  /** The folder the session started in. */
  cwd: '/home/user/jeeves-server',
  /** The session's transcript is sent. */
  share: true,
  /** Once-per-session work, and which copy of the plugin claimed it. */
  claims: {
    /** One copy of the plugin claimed the start-of-session work. */
    sessionStart: {
      /** The copy that claimed it. */
      version: '0.1.0+1a2b3c4d',
      /** At the start of the session. */
      at: '2026-12-14T05:20:00.000Z',
    },
  },
  /** Claude has searched the instance. */
  searched: true,
  /** Not a cloud session, or no tool under the plugin's own name yet. */
  ownNameSeen: false,
  /** One group was reminded, the other never. */
  reminders: {
    /** Reminded once, then a search followed. */
    filesystem: {
      /** One of the three a session allows. */
      count: 1,
      /** So this group gets no more. */
      answered: true,
    },
    /** No reminder yet. */
    web: {
      /** None given. */
      count: 0,
      /** A search answers only a group that had a reminder. */
      answered: false,
    },
  },
  /** The session's own log and one subagent's. */
  logs: {
    /** The session's own log. */
    main: {
      /** Where Claude Code writes it. */
      path: `/home/user/.claude/projects/p/${SESSION_ID}.jsonl`,
      /** Everything before this byte was taken. */
      acked: 4096,
    },
    /** A subagent's log. */
    [AGENT_ID]: {
      /** Beside the session's own, in its folder. */
      path: `/home/user/.claude/projects/p/${SESSION_ID}/subagents/agent-${AGENT_ID}.jsonl`,
      /** Nothing was taken yet. */
      acked: 0,
    },
  },
  /** No send has failed. */
  failures: {
    /** None. */
    count: 0,
    /** None. */
    sinceNotice: 0,
    /** Null until a send fails. */
    lastAt: null,
    /** Null until a send fails. */
    lastStatus: null,
  },
} satisfies StateFile;

/** State files. */
export const stateFile = {
  /** Files the schema accepts. */
  valid: {
    /** A session in progress. */
    state,
    /** A session that ended. */
    ended: {
      ...state,
      /** When its `SessionEnd` hook ran. */
      endedAt: '2026-12-14T05:40:00.000Z',
    },
    /** A session sent with a pass. */
    sending: {
      ...state,
      /** What `server_sharing` led to. */
      sending: {
        /** It began as a copy of another session. */
        since: '2026-12-14T05:20:00.000Z',
        /** The pass the ticket was traded for. */
        pass: {
          /** What the hooks send. */
          pass: 'pass-1',
          /** A week later. */
          expiresAt: '2026-12-21T05:20:00.000Z',
        },
        /** Sharing was turned off since. */
        paused: true,
        /** Claude asked for a new ticket then. */
        askedAt: '2026-12-14T05:28:00.000Z',
      },
    },
    /** A project's main chat, sent through the connector. */
    mainChat: {
      ...state,
      /** What `server_sharing` led to. */
      sending: {
        /** Whose main chat. */
        mainChat: PROJECT,
        /** Its network refuses the instance. */
        blocked: 'due',
        /** What the last turn's end wrote. */
        outbox: {
          /** Its files. */
          files: [
            {
              /** The first. */
              file: '0-1.json',
              /** How far the log is there with it. */
              end: 400,
              /** Claude opened it. */
              opened: true,
            },
            {
              /** The second, not opened yet. */
              file: '0-2.json',
              /** How far with both. */
              end: 800,
            },
          ],
          /** All of it was new. */
          from: 0,
          /** Tool calls followed, which don't go. */
          read: 900,
          /** The first since the log got further. */
          unopened: 0,
        },
      },
    },
    /** A session with a ticket that can't be traded yet. */
    waiting: {
      ...state,
      /** What `server_sharing` led to. */
      sending: {
        /** From its last answer. */
        ticket: {
          /** What to trade. */
          ticket: 'ticket-2',
          /** When it came. */
          at: '2026-12-14T05:29:00.000Z',
        },
        /** Two parts of a long line arrived. */
        part: {
          /** Which line. */
          key: 'line',
          /** The third is next. */
          sent: 2,
        },
        /** The network refused the instance, and Claude knows. */
        blocked: 'told',
      },
    },
    /** A session whose sends fail. */
    failing: {
      ...state,
      /** Enough failures for the user to be told. */
      failures: {
        /** All of them. */
        count: 4,
        /** Fewer than `count`: the user was already told once. */
        sinceNotice: 3,
        /** The latest failure. */
        lastAt: '2026-12-14T05:29:59.500Z',
        /** The key was refused. */
        lastStatus: 401,
      },
    },
  },
  /** Files the schema refuses, each for one reason. */
  invalid: {
    /** A later version, which this schema can't read. */
    unknownVersion: {
      ...state,
      /** The next version. */
      v: 2,
    },
    /** An offset can't be below the start of the log. */
    negativeOffset: {
      ...state,
      /** One log, badly counted. */
      logs: {
        /** The session's own log. */
        main: {
          /** Any path will do. */
          path: '/x.jsonl',
          /** One byte before the start. */
          acked: -1,
        },
      },
    },
    /** The file holds only what the contract names. */
    unknownField: {
      ...state,
      /** A key no version has. */
      extra: true,
    },
  },
};
