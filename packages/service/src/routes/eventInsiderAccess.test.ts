/**
 * `/event` with an insider's MCP key in `X-Jeeves-Event-Key` (Decisions 171, 174):
 * the header alone decides who is sending (`k` ignored, no fallback to it),
 * any insider's MCP key counts unless their own deny covers `/event` (server
 * spec 3.23, Design 4), their event reaches
 * only insider routes and carries their identity, and a webhook never
 * reaches an insider route. Real access hook and keys.
 */

import {
  transcriptChunk,
  values,
} from '@karmaniverous/jeeves-server-claude/contracts/fixtures';
import { computeMcpKey } from '@karmaniverous/jeeves-server-core';
import type { FastifyInstance } from 'fastify';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  MACHINE_SEED,
  makeRuntimeConfig,
  scopes,
} from '../testing/authFixture.js';
import { catalogRoutes } from '../testing/catalogRoutes.js';
import { serverError, testApp } from '../testing/testApp.js';
import { computeInsiderKey } from '../util/crypto.js';

const ANN_MCP_SEED = 'ann-mcp-seed-0123456789';
const BOB_MCP_SEED = 'bob-mcp-seed-0123456789';
const EVE_MCP_SEED = 'eve-mcp-seed-0123456789';
const config = makeRuntimeConfig({
  extraInsiders: [
    {
      email: values.INSIDER,
      seed: 'ann-seed-0123456789',
      scopes: null,
      keyCreatedAt: null,
      mcpSeed: ANN_MCP_SEED,
    },
    // Scoped to nothing a transcript touches: only their own deny would stop them.
    {
      email: values.PARTICIPANT,
      seed: 'bob-seed-0123456789',
      scopes: scopes(['/x/**']),
      keyCreatedAt: null,
      mcpSeed: BOB_MCP_SEED,
    },
    // The operator wrote `deny: ['/event']` in this one's own entry.
    {
      email: 'eve@example.com',
      seed: 'eve-seed-0123456789',
      scopes: { ...scopes(['/**'], ['/event']), explicitDeny: ['/event'] },
      keyCreatedAt: null,
      mcpSeed: EVE_MCP_SEED,
    },
  ],
  overrides: {
    events: {
      ping: { cmd: 'ping', schema: { type: 'object', required: ['kind'] } },
      'claude-transcript': {
        cmd: 'drain',
        schema: {
          type: 'object',
          properties: { type: { const: 'jeeves.claude.transcript' } },
          required: ['type'],
        },
        insiders: true,
      },
    },
  },
});

const enqueue = vi.hoisted(() => vi.fn());
vi.mock('../config/index.js', () => ({
  getConfig: () => config,
  resetConfig: vi.fn(),
}));
vi.mock('../services/eventQueue.js', () => ({ enqueue, appendEvent: vi.fn() }));
vi.mock('../services/eventLog.js', () => ({ logEvent: vi.fn() }));

const { addAccessHook } = await import('../api/accessHook.js');
const { INVALID_EVENT_KEY_ERROR } = await import('../auth/eventInsider.js');
const { eventHandlers } = await import('./event.js');

let app: FastifyInstance;
beforeAll(async () => {
  app = testApp();
  addAccessHook(app);
  await app.register(catalogRoutes(eventHandlers));
  await app.ready();
});
afterAll(async () => {
  await app.close();
});
beforeEach(() => {
  enqueue.mockReset();
});

const { main } = transcriptChunk.valid;
const machineKey = computeInsiderKey(MACHINE_SEED);
const INVALID = serverError('SERVER_UNAUTHORIZED', INVALID_EVENT_KEY_ERROR);

/** POST /event with optional `X-Jeeves-Event-Key` and `k`. */
const send = (body: object, opts: { eventKey?: string; k?: string } = {}) =>
  app.inject({
    method: 'POST',
    url: opts.k === undefined ? '/event' : `/event?k=${opts.k}`,
    headers:
      opts.eventKey === undefined
        ? {}
        : { 'x-jeeves-event-key': opts.eventKey },
    payload: body,
  });

describe('X-Jeeves-Event-Key at /event', () => {
  it.each([
    ['an insider', ANN_MCP_SEED, values.INSIDER],
    ['a scoped insider', BOB_MCP_SEED, values.PARTICIPANT],
  ])("files %s's transcript as them", async (_case, seed, insider) => {
    const res = await send(main, { eventKey: computeMcpKey(seed) });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ matched: 'claude-transcript' });
    const [name, , body, , queuedFor] = enqueue.mock.calls[0] as [
      string,
      string,
      { identity: unknown },
      number,
      unknown,
    ];
    expect([name, queuedFor]).toEqual([
      'claude-transcript',
      {
        insider,
        transcript: { insider, session: values.SESSION_ID },
      },
    ]);
    expect(body.identity).toEqual({
      insider,
      via: 'mcpKey',
      client: values.PLUGIN_CLIENT,
    });
  });

  it.each([
    ['a transcript', main],
    ['any other event', { kind: 'ping' }],
  ])('refuses %s of an insider with a deny on /event', async (_case, body) => {
    const res = await send(body, { eventKey: computeMcpKey(EVE_MCP_SEED) });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'SERVER_OUT_OF_SCOPE' });
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("never sends an insider's event to a webhook route", async () => {
    const res = await send(
      { kind: 'ping' },
      { eventKey: computeMcpKey(ANN_MCP_SEED) },
    );
    expect(res.json()).toEqual({ matched: null });
    expect(enqueue).not.toHaveBeenCalled();
  });

  it.each([
    ['an unknown key', 'not-a-key'],
    ['an empty header', ''],
    ['a URL key', machineKey],
  ])('refuses %s, with no fallback to a valid k', async (_case, eventKey) => {
    const res = await send({ kind: 'ping' }, { eventKey, k: machineKey });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual(INVALID);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('refuses a repeated header, even of a valid key', async () => {
    const key = computeMcpKey(ANN_MCP_SEED);
    const res = await app.inject({
      method: 'POST',
      url: '/event',
      headers: { 'x-jeeves-event-key': [key, key] },
      payload: main,
    });
    expect(res.statusCode).toBe(401);
  });

  it('ignores k when the header names an insider', async () => {
    const res = await send(
      { kind: 'ping' },
      { eventKey: computeMcpKey(ANN_MCP_SEED), k: machineKey },
    );
    expect(res.json()).toEqual({ matched: null });
  });
});

describe('a webhook at /event', () => {
  it("ignores another service's X-Event-Key (Bitbucket sends one): k decides", async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/event?k=${machineKey}`,
      headers: { 'x-event-key': 'repo:push' },
      payload: { kind: 'ping' },
    });
    expect(res.json()).toEqual({ matched: 'ping' });
  });

  it('reaches its own routes as before', async () => {
    const res = await send({ kind: 'ping' }, { k: machineKey });
    expect(res.json()).toEqual({ matched: 'ping' });
    expect(enqueue.mock.calls[0]).toHaveLength(4);
  });

  it('never reaches an insider route, even with a transcript', async () => {
    const res = await send(main, { k: machineKey });
    expect(res.json()).toEqual({ matched: null });
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("can't use an insider's MCP key as k", async () => {
    const res = await send(main, { k: computeMcpKey(ANN_MCP_SEED) });
    expect(res.statusCode).toBe(401);
  });
});
