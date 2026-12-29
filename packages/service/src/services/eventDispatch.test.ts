import {
  transcriptChunk,
  values,
} from '@karmaniverous/jeeves-server-claude/contracts/fixtures';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const enqueue = vi.hoisted(() => vi.fn());
const logEvent = vi.hoisted(() => vi.fn());
vi.mock('./eventQueue.js', () => ({ enqueue }));
vi.mock('./eventLog.js', () => ({ logEvent }));
vi.mock('../config/index.js', () => ({
  getConfig: () => ({
    eventTimeoutMs: 1000,
    resolvedInsiders: [values.INSIDER, values.PARTICIPANT].map((email) => ({
      email,
      seed: 's',
      scopes: null,
      keyCreatedAt: null,
    })),
    events: {
      ping: { cmd: 'ping', schema: { type: 'object', required: ['kind'] } },
      transcript: {
        cmd: 'drain',
        schema: {
          type: 'object',
          properties: { type: { const: 'jeeves.claude.transcript' } },
          required: ['type'],
        },
        insiders: true,
      },
      mapped: {
        cmd: 'mapped',
        schema: { type: 'object', required: ['mapped'] },
        map: {
          kept: { $: { method: '$.lib._.get', params: ['$.input', 'mapped'] } },
          identity: 'from the map',
          receivedAt: 'from the map',
        },
        insiders: true,
      },
    },
  }),
}));

const { dispatchEvent } = await import('./eventDispatch.js');

const { main } = transcriptChunk.valid;
const RECEIVED_AT = values.RECEIVED_AT;

beforeEach(() => {
  enqueue.mockReset();
  logEvent.mockReset();
});

describe('dispatchEvent', () => {
  it(
    'replaces any identity or receivedAt the body or the map produced',
    {
      meta: {
        harm: 'access',
        catches: "A person can file a conversation under somebody else's name.",
      },
    },
    async () => {
      await dispatchEvent(
        {
          mapped: 'm',
          identity: { insider: 'forged@example.com' },
          receivedAt: 'then',
        },
        { insider: values.INSIDER, via: 'grant', receivedAt: RECEIVED_AT },
      );
      expect(enqueue.mock.calls[0][2]).toEqual({
        kept: 'm',
        identity: { insider: values.INSIDER, via: 'grant' },
        receivedAt: RECEIVED_AT,
      });
    },
  );

  it(
    'never logs the body of a webhook carrying a transcript',
    {
      meta: {
        harm: 'access',
        catches:
          'A conversation that nobody asked to save ends up in the event log.',
      },
    },
    async () => {
      await expect(dispatchEvent(main)).resolves.toBeNull();
      expect(logEvent).toHaveBeenCalledWith({ event: null, matched: false });
    },
  );

  it.each([
    ['a record', { type: 'jeeves.claude.record' }],
    ['a mistyped type', { type: 'jeeves-claude.transcript', lines: ['x'] }],
    ['any other body', { other: 1 }],
  ])(
    "logs an insider's unmatched event (%s) with the insider, never the body",
    {
      meta: {
        harm: 'access',
        catches:
          'What a person sent ends up in the event log, which administrators read.',
      },
    },
    async (_case, body) => {
      const sender = { insider: values.INSIDER, via: 'grant' as const };
      await expect(dispatchEvent(body, sender)).resolves.toBeNull();
      expect(logEvent).toHaveBeenCalledWith({
        event: null,
        matched: false,
        insider: values.INSIDER,
      });
    },
  );
});
