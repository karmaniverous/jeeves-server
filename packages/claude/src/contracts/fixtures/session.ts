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
  v: 1,
  sessionId: SESSION_ID,
  createdAt: '2026-12-14T05:20:00.000Z',
  updatedAt: '2026-12-14T05:29:59.500Z',
  cwd: '/home/user/jeeves-server',
  share: true,
  claims: {
    sessionStart: { version: '0.1.0+1a2b3c4d', at: '2026-12-14T05:20:00.000Z' },
  },
  searched: true,
  ownNameSeen: false,
  reminders: {
    filesystem: { count: 1, answered: true },
    web: { count: 0, answered: false },
  },
  logs: {
    main: {
      path: `/home/user/.claude/projects/p/${SESSION_ID}.jsonl`,
      acked: 4096,
    },
    [AGENT_ID]: {
      path: `/home/user/.claude/projects/p/${SESSION_ID}/subagents/agent-${AGENT_ID}.jsonl`,
      acked: 0,
    },
  },
  failures: { count: 0, sinceNotice: 0, lastAt: null, lastStatus: null },
} satisfies StateFile;

/** State files. */
export const stateFile = {
  valid: {
    state,
    ended: { ...state, endedAt: '2026-12-14T05:40:00.000Z' },
    failing: {
      ...state,
      failures: {
        count: 4,
        sinceNotice: 3,
        lastAt: '2026-12-14T05:29:59.500Z',
        lastStatus: 401,
      },
    },
  },
  invalid: {
    unknownVersion: { ...state, v: 2 },
    negativeOffset: {
      ...state,
      logs: { main: { path: '/x.jsonl', acked: -1 } },
    },
    unknownField: { ...state, extra: true },
  },
};

const lineBytes = new TextEncoder().encode(LOG_LINE).length + 1;

const main = {
  type: 'jeeves.claude.transcript',
  v: 1,
  sessionId: SESSION_ID,
  agentId: null,
  participant: null,
  cwd: '/home/user/jeeves-server',
  offset: 4096,
  endOffset: 4096 + lineBytes,
  lines: [LOG_LINE],
  part: null,
  keyVia: 'local',
  client: PLUGIN_CLIENT,
  final: false,
} satisfies TranscriptChunk;

/** Transcript chunks. */
export const transcriptChunk = {
  valid: {
    main,
    subagent: {
      ...main,
      agentId: AGENT_ID,
      offset: 0,
      endOffset: lineBytes,
    } satisfies TranscriptChunk,
    cloud: {
      ...main,
      participant: PARTICIPANT,
      keyVia: 'networkSecret',
    } satisfies TranscriptChunk,
    part: {
      ...main,
      lines: [LOG_LINE.slice(0, 40)],
      part: { index: 0, of: 2 },
    } satisfies TranscriptChunk,
    final: { ...main, final: true } satisfies TranscriptChunk,
    empty: {
      ...main,
      lines: [],
      endOffset: main.offset,
    } satisfies TranscriptChunk,
  },
  invalid: {
    unknownVersion: { ...main, v: 2 },
    unknownType: { ...main, type: 'jeeves.claude.other' },
    backwards: { ...main, endOffset: main.offset - 1 },
    partWithTwoLines: { ...main, part: { index: 0, of: 2 }, lines: ['a', 'b'] },
    partIndexOutOfRange: { ...main, lines: ['a'], part: { index: 2, of: 2 } },
    badKeyVia: { ...main, keyVia: 'url' },
    skillsClient: { ...main, client: SKILLS_CLIENT },
    identityInBody: { ...main, identity: { insider: 'x', via: 'mcpKey' } },
    tooLarge: { ...main, lines: ['x'.repeat(900 * 1024)] },
  },
};

/** `/event`'s answers. */
export const eventAnswer = {
  valid: {
    transcript: { matched: 'claude-transcript' } satisfies EventAnswer,
    record: { matched: 'claude-record' } satisfies EventAnswer,
    other: { matched: 'jira' } satisfies EventAnswer,
    unmatched: { matched: null } satisfies EventAnswer,
  },
  invalid: {
    missing: {},
    emptyName: { matched: '' },
  },
};
