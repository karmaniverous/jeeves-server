import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  recordAnswer,
  recordInput,
  values,
} from '@karmaniverous/jeeves-server-claude/contracts/fixtures';
import { computeMcpKey } from '@karmaniverous/jeeves-server-core';
import type { FastifyInstance } from 'fastify';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { makeRuntimeConfig, scopes } from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';

const MCP_SEED = 'ann-mcp-seed-0123456789';
const BOB = 'bob@example.com';
const BOB_MCP_SEED = 'bob-mcp-seed-0123456789';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'record-'));
const RECORD_ROUTE = {
  cmd: 'drain',
  schema: {
    type: 'object',
    properties: { type: { const: 'jeeves.claude.record' } },
    required: ['type'],
  },
  insiders: true,
};
const config = makeRuntimeConfig({
  extraInsiders: [
    {
      email: values.INSIDER,
      seed: 'ann-seed-0123456789',
      scopes: null,
      keyCreatedAt: null,
      mcpSeed: MCP_SEED,
    },
    {
      email: BOB,
      seed: 'bob-seed-0123456789',
      scopes: null,
      keyCreatedAt: null,
      mcpSeed: BOB_MCP_SEED,
    },
  ],
  overrides: { eventQueuePath: path.join(dir, 'queue.jsonl') },
});

const enqueue = vi.hoisted(() => vi.fn());
vi.mock('../../config/index.js', () => ({
  getConfig: () => config,
  resetConfig: vi.fn(),
}));
vi.mock('../../services/eventQueue.js', () => ({ enqueue }));
vi.mock('../../services/eventLog.js', () => ({ logEvent: vi.fn() }));

const { addAccessHook } = await import('../../api/accessHook.js');
const { EventsDenied } = await import('../../api/errors.js');
const { forgetRecordIds } = await import('../../services/recordIds.js');
const { recordHandlers } = await import('./record.js');

let app: FastifyInstance;
beforeAll(async () => {
  app = testApp();
  addAccessHook(app);
  await app.register(catalogRoutes(recordHandlers));
  await app.ready();
});
afterAll(async () => {
  await app.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  enqueue.mockReset();
  config.events = { 'claude-record': RECORD_ROUTE };
  fs.rmSync(path.join(dir, 'queue.jsonl.records.json'), { force: true });
  forgetRecordIds();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(values.RECEIVED_AT));
});
afterEach(() => {
  vi.useRealTimers();
});

const { input, minimal } = recordInput.valid;

/** POST /api/record with a bearer token or a URL key. */
const post = (body: object, auth: { bearer?: string; k?: string }) =>
  app.inject({
    method: 'POST',
    url: auth.k === undefined ? '/api/record' : `/api/record?k=${auth.k}`,
    headers:
      auth.bearer === undefined
        ? {}
        : { authorization: `Bearer ${auth.bearer}` },
    payload: body,
  });

const mcpKey = { bearer: computeMcpKey(MCP_SEED) };

/** The body of the nth enqueue. */
const queued = (n = 0) => (enqueue.mock.calls[n] as unknown[])[2];

describe('record with an MCP key', () => {
  it(
    'gives a retry within a day the same receivedAt, and a new id a new one',
    {
      meta: {
        harm: 'unwanted-run',
        catches:
          'A record that is sent again after a lost reply is filed twice.',
      },
    },
    async () => {
      await post(input, mcpKey);
      vi.setSystemTime(new Date(Date.parse(values.RECEIVED_AT) + 60_000));
      const retry = await post(input, mcpKey);
      expect(retry.json()).toEqual(recordAnswer.valid.filed);
      expect(queued(1)).toMatchObject({ receivedAt: values.RECEIVED_AT });
      const other = await post(
        { ...minimal, recordId: '1c9e6c4a-5d3f-4a2b-9c8d-7e6f5a4b3c2d' },
        mcpKey,
      );
      expect(other.json()).toMatchObject({
        receivedAt: '2026-12-14T05:31:00.123Z',
      });
    },
  );
});

describe('record with any other credential', () => {
  it(
    'refuses an insider whose own deny covers /event with 403',
    {
      meta: {
        harm: 'access',
        catches: 'A person who may not send events can file records.',
      },
    },
    async () => {
      const [, ann] = config.resolvedInsiders;
      ann.scopes = { ...scopes(['/**']), explicitDeny: ['/event'] };
      const res = await post(minimal, mcpKey);
      ann.scopes = null;
      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({
        code: 'SERVER_OUT_OF_SCOPE',
        message: new EventsDenied().message,
      });
      expect(enqueue).not.toHaveBeenCalled();
    },
  );
});
