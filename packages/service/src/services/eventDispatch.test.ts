// @vitest-environment node
/**
 * Dispatching an event (Decision 171, 182): a webhook is queued as sent; an
 * insider's event is queued with the server's `identity` and `receivedAt`
 * after the map, replacing any the body or the map produced, as the drain's
 * stdin contract wants it; an unmatched body is logged, except a Claude
 * plugin event's.
 */

import { transcriptStdinSchema } from '@karmaniverous/jeeves-server-claude/contracts';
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
  it('queues a webhook as sent, unstamped and unmarked', async () => {
    await expect(dispatchEvent({ kind: 'ping', identity: 'x' })).resolves.toBe(
      'ping',
    );
    expect(enqueue).toHaveBeenCalledWith(
      'ping',
      'ping',
      { kind: 'ping', identity: 'x' },
      1000,
    );
  });

  it("stamps an insider's chunk as the drain's stdin contract wants it", async () => {
    await expect(
      dispatchEvent(main, {
        insider: values.INSIDER,
        via: 'mcpKey',
        receivedAt: RECEIVED_AT,
      }),
    ).resolves.toBe('transcript');
    const [name, cmd, body, timeoutMs, insider] = enqueue.mock
      .calls[0] as unknown[];
    expect([name, cmd, timeoutMs, insider]).toEqual([
      'transcript',
      'drain',
      1000,
      values.INSIDER,
    ]);
    expect(body).toEqual({
      ...main,
      identity: {
        insider: values.INSIDER,
        via: 'mcpKey',
        client: values.PLUGIN_CLIENT,
      },
      receivedAt: RECEIVED_AT,
    });
    expect(transcriptStdinSchema.safeParse(body).success).toBe(true);
  });

  it('names the participant the body gives', async () => {
    await dispatchEvent(
      { ...main, participant: values.PARTICIPANT },
      { insider: values.INSIDER, via: 'mcpKey' },
    );
    const body = enqueue.mock.calls[0][2] as {
      identity: { participant?: string };
    };
    expect(body.identity.participant).toBe(values.PARTICIPANT);
  });

  it('replaces any identity or receivedAt the body or the map produced', async () => {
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
  });

  it('stamps the time it received an event when given none', async () => {
    vi.useFakeTimers({ now: new Date(RECEIVED_AT) });
    try {
      await dispatchEvent(main, { insider: values.INSIDER, via: 'mcpKey' });
    } finally {
      vi.useRealTimers();
    }
    expect(
      (enqueue.mock.calls[0][2] as { receivedAt: string }).receivedAt,
    ).toBe(RECEIVED_AT);
  });

  it("logs an unmatched webhook's body, and queues nothing", async () => {
    await expect(dispatchEvent({ other: 1 })).resolves.toBeNull();
    expect(enqueue).not.toHaveBeenCalled();
    expect(logEvent).toHaveBeenCalledWith({
      event: null,
      matched: false,
      bodyPreview: '{"other":1}',
    });
  });

  it('never logs the body of a webhook carrying a transcript', async () => {
    await expect(dispatchEvent(main)).resolves.toBeNull();
    expect(logEvent).toHaveBeenCalledWith({ event: null, matched: false });
  });

  it.each([
    ['a record', { type: 'jeeves.claude.record' }],
    ['a mistyped type', { type: 'jeeves-claude.transcript', lines: ['x'] }],
    ['any other body', { other: 1 }],
  ])(
    "logs an insider's unmatched event (%s) with the insider, never the body",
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

  it('logs the body of an unmatched event of another type', async () => {
    await dispatchEvent({ type: 'jeeves.other' });
    expect(logEvent.mock.calls[0][0]).toHaveProperty('bodyPreview');
  });
});
