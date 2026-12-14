/**
 * Fixtures for records and what the drain receives and files: `server_record`'s input, event and answer, the stdin events with the server's stamp, and filed envelopes.
 *
 * @packageDocumentation
 */

import type {
  FiledEnvelope,
  RecordAnswer,
  RecordEvent,
  RecordInput,
  StdinEvent,
} from '../index.js';
import { transcriptChunk } from './session.js';
import {
  INSIDER,
  LOG_LINE,
  PARTICIPANT,
  PLUGIN_CLIENT,
  RECEIVED_AT,
  RECORD_ID,
  SESSION_ID,
  SKILLS_CLIENT,
} from './values.js';

const input = {
  recordId: RECORD_ID,
  thread: SESSION_ID,
  title: 'jeeves-server 3.20.0 review settled',
  decided: ['Insider-route retries wait in a retry file'],
  rejected: ['Inline retries in the batch'],
  checked: ['The queue advances its cursor per batch'],
  body: '## Why\n\nThe batch would stall for 12 minutes.',
  project: 'jeeves-server',
  cwd: '/home/user/jeeves-server',
  client: SKILLS_CLIENT,
} satisfies RecordInput;

/** `server_record` inputs. */
export const recordInput = {
  valid: {
    input,
    minimal: {
      recordId: RECORD_ID,
      thread: 'chat-5d3f',
      title: 'A settled question',
      decided: [],
      rejected: [],
      checked: [],
      client: SKILLS_CLIENT,
    } satisfies RecordInput,
  },
  invalid: {
    notUuid: { ...input, recordId: 'record-1' },
    longTitle: { ...input, title: 'x'.repeat(201) },
    largeBody: { ...input, body: 'x'.repeat(64 * 1024 + 1) },
    wrongClient: { ...input, client: PLUGIN_CLIENT },
  },
};

const recordEvent = {
  type: 'jeeves.claude.record',
  v: 1,
  ...input,
  receivedAt: RECEIVED_AT,
} satisfies RecordEvent;

/** Record events, as `server_record` enqueues them. */
export const recordEventFile = {
  valid: { recordEvent },
  invalid: {
    unknownVersion: { ...recordEvent, v: 2 },
    secondsOnly: { ...recordEvent, receivedAt: '2026-12-14T05:30:00Z' },
  },
};

/** `server_record`'s answers. */
export const recordAnswer = {
  valid: {
    filed: {
      matched: 'claude-record',
      recordId: RECORD_ID,
      receivedAt: RECEIVED_AT,
    } satisfies RecordAnswer,
    unmatched: {
      matched: null,
      recordId: RECORD_ID,
      receivedAt: RECEIVED_AT,
    } satisfies RecordAnswer,
  },
  invalid: {
    otherRoute: {
      matched: 'jira',
      recordId: RECORD_ID,
      receivedAt: RECEIVED_AT,
    },
  },
};

const { main, cloud, part } = transcriptChunk.valid;

const transcript = {
  ...main,
  identity: { insider: INSIDER, via: 'mcpKey', client: PLUGIN_CLIENT },
  receivedAt: RECEIVED_AT,
} satisfies StdinEvent;

/** Events as a drain command reads them on stdin. */
export const stdinEvent = {
  valid: {
    transcript,
    cloudWithParticipant: {
      ...cloud,
      identity: {
        insider: INSIDER,
        via: 'mcpKey',
        client: PLUGIN_CLIENT,
        participant: PARTICIPANT,
      },
      receivedAt: RECEIVED_AT,
    } satisfies StdinEvent,
    part: { ...transcript, ...part } satisfies StdinEvent,
    recordByGrant: {
      ...recordEvent,
      identity: { insider: INSIDER, via: 'grant', client: SKILLS_CLIENT },
    } satisfies StdinEvent,
    recordByMcpKey: {
      ...recordEvent,
      identity: { insider: INSIDER, via: 'mcpKey', client: SKILLS_CLIENT },
    } satisfies StdinEvent,
    emptyClientVersion: {
      ...transcript,
      identity: { ...transcript.identity, client: { name: 'x', version: '' } },
    } satisfies StdinEvent,
    foreignClient: {
      ...transcript,
      identity: {
        ...transcript.identity,
        client: { name: 'my-tool', version: '1' },
      },
    } satisfies StdinEvent,
  },
  invalid: {
    withoutIdentity: { ...main, receivedAt: RECEIVED_AT },
    withoutReceivedAt: { ...main, identity: transcript.identity },
    unknownVia: { ...transcript, identity: { insider: INSIDER, via: 'url' } },
    unknownType: { ...transcript, type: 'jeeves.claude.other' },
    unknownVersion: { ...transcript, v: 2 },
    partWithTwoLines: { ...transcript, ...part, lines: ['a', 'b'] },
    clientWithExtraKey: {
      ...transcript,
      identity: {
        ...transcript.identity,
        client: { ...PLUGIN_CLIENT, build: '1' },
      },
    },
  },
};

const message = JSON.parse(LOG_LINE) as Record<string, unknown>;

const byKey = {
  v: 1,
  metadata: {
    thread: SESSION_ID,
    agentId: null,
    participant: INSIDER,
    participantRule: 'key',
    credential: { insider: INSIDER, via: 'mcpKey', keyVia: 'local' },
    client: PLUGIN_CLIENT,
    receivedAt: RECEIVED_AT,
  },
  message,
} satisfies FiledEnvelope;

/** Filed envelopes. */
export const filedEnvelope = {
  valid: {
    byKey,
    foreignClient: {
      ...byKey,
      metadata: {
        ...byKey.metadata,
        client: { name: 'my-tool', version: '1' },
      },
    } satisfies FiledEnvelope,
    byEmail: {
      v: 1,
      metadata: {
        thread: SESSION_ID,
        agentId: null,
        participant: PARTICIPANT,
        participantRule: 'email',
        credential: {
          insider: INSIDER,
          via: 'mcpKey',
          keyVia: 'networkSecret',
        },
        client: PLUGIN_CLIENT,
        receivedAt: RECEIVED_AT,
      },
      message,
    } satisfies FiledEnvelope,
    record: {
      v: 1,
      metadata: {
        thread: SESSION_ID,
        agentId: null,
        participant: INSIDER,
        participantRule: 'grant',
        credential: { insider: INSIDER, via: 'grant' },
        client: SKILLS_CLIENT,
        receivedAt: RECEIVED_AT,
      },
      message: { ...input },
    } satisfies FiledEnvelope,
  },
  invalid: {
    unknownVersion: { ...byKey, v: 2 },
    unknownRule: {
      v: 1,
      metadata: {
        thread: SESSION_ID,
        agentId: null,
        participant: INSIDER,
        participantRule: 'claimed',
        credential: { insider: INSIDER, via: 'mcpKey' },
        receivedAt: RECEIVED_AT,
      },
      message,
    },
  },
};
