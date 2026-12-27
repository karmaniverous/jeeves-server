/**
 * Fixtures for what the hooks send: transcript chunks (the session's log, a subagent's, a long line in parts, a cloud session's) and `/event`'s answers.
 *
 * @packageDocumentation
 */

import type { EventAnswer, TranscriptChunk } from '../index.js';
import { passAnswer } from './pass.js';
import {
  AGENT_ID,
  LOG_LINE,
  PARTICIPANT,
  PLUGIN_CLIENT,
  SESSION_ID,
  SKILLS_CLIENT,
} from './values.js';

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
    /** A chunk sent with a pass, as every session without a key does. */
    withPass: {
      ...main,
      /** The hook has no key. */
      keyVia: 'pass',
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
     * A chunk with nothing in it: with a pass the hooks send one to read the
     * setting while a session is off, and a reader must take one.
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
    /** Hooks send with a key of theirs, the environment's or a pass. */
    badKeyVia: {
      ...main,
      /** Never what a hook sends with. */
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
    /** A chunk sent with a pass was taken. */
    withPass: {
      /** Acknowledged as with a key. */
      matched: 'claude-transcript',
      /** The session is still kept. */
      sharing: 'on',
    } satisfies EventAnswer,
    /** The same, and the pass was more than a day old. */
    renewed: {
      /** Acknowledged. */
      matched: 'claude-transcript',
      /** Still kept. */
      sharing: 'on',
      /** For the sends that follow. */
      pass: passAnswer.valid.issued,
    } satisfies EventAnswer,
    /** The person turned sharing off meanwhile. */
    off: {
      /** Nothing was stored. */
      matched: null,
      /** The hooks send no more text. */
      sharing: 'off',
    } satisfies EventAnswer,
    /** A newer server says more than this schema knows. */
    newerServer: {
      /** Acknowledged all the same. */
      matched: 'claude-transcript',
      /** A field of a later version. */
      later: true,
    },
  },
  /** Answers the schema refuses. */
  invalid: {
    /** Nothing is stored for a session that is off. */
    storedWhileOff: {
      /** A route can't have taken it. */
      matched: 'claude-transcript',
      /** Off. */
      sharing: 'off',
    },
    /** A pass always says when it ends. */
    passWithoutEnd: {
      /** Valid. */
      matched: 'claude-transcript',
      /** Valid. */
      sharing: 'on',
      /** The time is missing. */
      pass: {
        /** A valid value. */
        pass: 'x',
      },
    },
    /** `matched` is always sent, null included. */
    missing: {},
    /** A route has a name. */
    emptyName: {
      /** Null is how no route is said. */
      matched: '',
    },
  },
};
