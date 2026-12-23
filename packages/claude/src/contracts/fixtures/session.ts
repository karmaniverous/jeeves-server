/**
 * Fixtures for what the hooks keep and send: the state file, transcript chunks (the session's log, a subagent's, a long line in parts, a cloud session's) and `/event`'s answers.
 *
 * @packageDocumentation
 */

import type { EventAnswer, StateFile, TranscriptChunk } from '../index.js';
import {
  AGENT_ID,
  LOG_LINE,
  PARTICIPANT,
  PLUGIN_CLIENT,
  SESSION_ID,
  SKILLS_CLIENT,
} from './values.js';

const state = {
  /** The current version. */
  v: 1,
  /** Claude Code's id for the session. */
  sessionId: SESSION_ID,
  /** When the session's first hook ran. */
  createdAt: '2026-12-14T05:20:00.000Z',
  /** When a hook last changed the file. */
  updatedAt: '2026-12-14T05:29:59.500Z',
  /** The folder the session started in. */
  cwd: '/home/user/jeeves-server',
  /** The session's transcript is sent. */
  share: true,
  /** Work done once a session has been claimed. */
  claims: {
    /** One copy of the plugin did the start-of-session work. */
    sessionStart: {
      /** The copy that did it. */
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

const lineBytes = new TextEncoder().encode(LOG_LINE).length + 1;

const main = {
  /** What a drain route matches on. */
  type: 'jeeves.claude.transcript',
  /** The current version. */
  v: 1,
  /** Claude Code's id for the session. */
  sessionId: SESSION_ID,
  /** Null: the session's own log. */
  agentId: null,
  /** Null: not a cloud session. */
  participant: null,
  /** The folder the session started in. */
  cwd: '/home/user/jeeves-server',
  /** Where the last acknowledged chunk ended. */
  offset: 4096,
  /** One line further, its newline included. */
  endOffset: 4096 + lineBytes,
  /** One whole line, without its newline. */
  lines: [LOG_LINE],
  /** Null: the line is whole. */
  part: null,
  /** The key was set on the user's machine. */
  keyVia: 'local',
  /** The instance's own plugin sends transcripts. */
  client: PLUGIN_CLIENT,
  /** More may follow. */
  final: false,
} satisfies TranscriptChunk;

/** Transcript chunks. */
export const transcriptChunk = {
  /** Chunks the schema accepts. */
  valid: {
    /** One line of the session's own log. */
    main,
    /** One line of a subagent's log. */
    subagent: {
      ...main,
      /** Which subagent. */
      agentId: AGENT_ID,
      /** Each log counts from its own start. */
      offset: 0,
      /** The end of its first line. */
      endOffset: lineBytes,
    } satisfies TranscriptChunk,
    /** A chunk from a cloud session. */
    cloud: {
      ...main,
      /** The session's user, who doesn't own the key. */
      participant: PARTICIPANT,
      /** The key is the cloud environment's secret. */
      keyVia: 'networkSecret',
    } satisfies TranscriptChunk,
    /** The first fragment of a line too long for one chunk. */
    part: {
      ...main,
      /** The one fragment: not valid JSON by itself. */
      lines: [LOG_LINE.slice(0, 40)],
      /** Which fragment it is. */
      part: {
        /** The first, counting from 0. */
        index: 0,
        /** The fragments the line was cut into. */
        of: 2,
      },
    } satisfies TranscriptChunk,
    /** The last chunk of a session that ended. */
    final: {
      ...main,
      /** Nothing follows. */
      final: true,
    } satisfies TranscriptChunk,
    /**
     * A chunk with nothing in it. The hooks send none, but a reader must take
     * one.
     */
    empty: {
      ...main,
      /** No lines. */
      lines: [],
      /** The same as `offset`, since no bytes are carried. */
      endOffset: main.offset,
    } satisfies TranscriptChunk,
  },
  /** Chunks the schema refuses, each for one reason. */
  invalid: {
    /** A later version, which this schema can't read. */
    unknownVersion: {
      ...main,
      /** The next version. */
      v: 2,
    },
    /** No contract describes this event. */
    unknownType: {
      ...main,
      /** In the plugins' namespace, but unknown. */
      type: 'jeeves.claude.other',
    },
    /** A chunk can't end before it starts. */
    backwards: {
      ...main,
      /** One byte before `offset`. */
      endOffset: main.offset - 1,
    },
    /** A part is one fragment of one line. */
    partWithTwoLines: {
      ...main,
      /** Valid by itself. */
      part: {
        /** The first fragment. */
        index: 0,
        /** Of two. */
        of: 2,
      },
      /** One too many for a part. */
      lines: ['a', 'b'],
    },
    /** The part comes after the last one. */
    partIndexOutOfRange: {
      ...main,
      /** One fragment, as a part should have. */
      lines: ['a'],
      /** Counted from 1 by mistake. */
      part: {
        /** Two parts are numbered 0 and 1. */
        index: 2,
        /** Two parts in all. */
        of: 2,
      },
    },
    /** Hooks get a key in one of two ways, and this is neither. */
    badKeyVia: {
      ...main,
      /** Never how a hook gets its key. */
      keyVia: 'url',
    },
    /** The shared plugin sends no transcripts. */
    skillsClient: {
      ...main,
      /** A valid client claim, but of the wrong plugin. */
      client: SKILLS_CLIENT,
    },
    /** Only the server says who sent an event. */
    identityInBody: {
      ...main,
      /** A sender's attempt to name itself. */
      identity: {
        /** Whoever the sender claims to be. */
        insider: 'x',
        /** A credential the server would have worked out itself. */
        via: 'mcpKey',
      },
    },
    /** The serialised chunk is over its limit. */
    tooLarge: {
      ...main,
      /** The limit in one line, before the other fields are added. */
      lines: ['x'.repeat(900 * 1024)],
    },
  },
};

/** `/event`'s answers. */
export const eventAnswer = {
  /** Answers the schema accepts. */
  valid: {
    /** The transcript route took it: the hook moves its offset on. */
    transcript: {
      /** The only name that acknowledges a chunk. */
      matched: 'claude-transcript',
    } satisfies EventAnswer,
    /** The record route took it. */
    record: {
      /** Not an acknowledgement of a chunk. */
      matched: 'claude-record',
    } satisfies EventAnswer,
    /** One of the instance's own webhook routes took it. */
    other: {
      /** Any name config gives a route. */
      matched: 'jira',
    } satisfies EventAnswer,
    /** Nothing took it, so a hook sends it again later. */
    unmatched: {
      /** No route. */
      matched: null,
    } satisfies EventAnswer,
  },
  /** Answers the schema refuses. */
  invalid: {
    /** `matched` is always sent, null included. */
    missing: {},
    /** A route has a name. */
    emptyName: {
      /** Null is how no route is said. */
      matched: '',
    },
  },
};
