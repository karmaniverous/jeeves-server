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
    ['a transcript', main],
    ['any other event', { kind: 'ping' }],
  ])(
    'refuses %s of an insider with a deny on /event',
    {
      meta: {
        harm: 'access',
        catches:
          'Someone with a wrong, old or limited key can file conversations.',
      },
    },
    async (_case, body) => {
      const res = await send(body, { eventKey: computeMcpKey(EVE_MCP_SEED) });
      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ code: 'SERVER_OUT_OF_SCOPE' });
      expect(enqueue).not.toHaveBeenCalled();
    },
  );

  it(
    "never sends an insider's event to a webhook route",
    {
      meta: {
        harm: 'access',
        catches:
          "A person's transcript is passed to the command of another service's webhook.",
      },
    },
    async () => {
      const res = await send(
        { kind: 'ping' },
        { eventKey: computeMcpKey(ANN_MCP_SEED) },
      );
      expect(res.json()).toEqual({ matched: null });
      expect(enqueue).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['an unknown key', 'not-a-key'],
    ['an empty header', ''],
    ['a URL key', machineKey],
  ])(
    'refuses %s, with no fallback to a valid k',
    {
      meta: {
        harm: 'access',
        catches:
          'A wrong key is accepted because another one is sent beside it.',
      },
    },
    async (_case, eventKey) => {
      const res = await send({ kind: 'ping' }, { eventKey, k: machineKey });
      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual(INVALID);
      expect(enqueue).not.toHaveBeenCalled();
    },
  );
});

describe('a webhook at /event', () => {
  it(
    'never reaches an insider route, even with a transcript',
    {
      meta: {
        harm: 'access',
        catches: "A webhook's key can file conversations in a person's name.",
      },
    },
    async () => {
      const res = await send(main, { k: machineKey });
      expect(res.json()).toEqual({ matched: null });
      expect(enqueue).not.toHaveBeenCalled();
    },
  );

  it(
    "can't use an insider's MCP key as k",
    {
      meta: {
        harm: 'access',
        catches: 'An MCP key can start the commands of webhooks.',
      },
    },
    async () => {
      const res = await send(main, { k: computeMcpKey(ANN_MCP_SEED) });
      expect(res.statusCode).toBe(401);
    },
  );
});
