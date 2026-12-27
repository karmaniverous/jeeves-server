/**
 * `record` (`POST /api/record`; Claude plugin spec §4.13, Decisions 66, 179, 182) against the plugin's contracts and fixtures, with the real access hook and keys: an MCP key files as its insider, a retry keeps its `receivedAt`, the enqueued event is the drain's stdin record, a grant is stamped `via: 'grant'`, an unmatched record answers `matched: null`, an invalid input is 400, and any credential but a bearer is 403 naming `write`.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  recordAnswerSchema,
  recordStdinSchema,
} from '@karmaniverous/jeeves-server-claude/contracts';
import {
  recordAnswer,
  recordInput,
  stdinEvent,
  values,
} from '@karmaniverous/jeeves-server-claude/contracts/fixtures';
import { computeMcpKey } from '@karmaniverous/jeeves-server-core';
import type { FastifyInstance, FastifyRequest } from 'fastify';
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

import type { Identity } from '../../auth/credentials.js';
import {
  MACHINE_SEED,
  makeRuntimeConfig,
  scopes,
} from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { serverError, testApp } from '../../testing/testApp.js';
import { computeInsiderKey } from '../../util/crypto.js';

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
const { bearerRequiredError } = await import('../../api/identityAccess.js');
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
  it("files the record as the key's insider, as the drain reads it", async () => {
    const res = await post(input, mcpKey);
    expect(res.statusCode).toBe(200);
    expect(recordAnswerSchema.parse(res.json())).toEqual(
      recordAnswer.valid.filed,
    );
    const [name, cmd, , , sender] = enqueue.mock.calls[0] as unknown[];
    expect([name, cmd, sender]).toEqual([
      'claude-record',
      'drain',
      { insider: values.INSIDER },
    ]);
    expect(recordStdinSchema.parse(queued())).toEqual(
      stdinEvent.valid.recordByMcpKey,
    );
  });

  it('gives a retry within a day the same receivedAt, and a new id a new one', async () => {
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
  });

  it("keeps each insider's record ids apart", async () => {
    await post(input, mcpKey);
    vi.setSystemTime(new Date(Date.parse(values.RECEIVED_AT) + 60_000));
    const bob = await post(input, { bearer: computeMcpKey(BOB_MCP_SEED) });
    expect(bob.json()).toMatchObject({
      receivedAt: '2026-12-14T05:31:00.123Z',
    });
    expect((enqueue.mock.calls[1] as unknown[])[4]).toEqual({ insider: BOB });
  });

  it('answers matched: null, unfiled, when no insider route takes it', async () => {
    config.events = {};
    const res = await post(input, mcpKey);
    expect(recordAnswerSchema.parse(res.json())).toEqual(
      recordAnswer.valid.unmatched,
    );
    expect(enqueue).not.toHaveBeenCalled();
  });

  it.each(Object.entries(recordInput.invalid))(
    'refuses an invalid input (%s) with 400',
    async (_case, body) => {
      const res = await post(body, mcpKey);
      expect(res.statusCode).toBe(400);
      expect(enqueue).not.toHaveBeenCalled();
    },
  );
});

describe('record with any other credential', () => {
  it('refuses a machine key with 403 naming write', async () => {
    const res = await post(minimal, { k: computeInsiderKey(MACHINE_SEED) });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual(
      serverError('SERVER_FORBIDDEN', bearerRequiredError('write')),
    );
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('refuses an insider whose own deny covers /event with 403', async () => {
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
  });

  it('refuses an unknown bearer with 401', async () => {
    const res = await post(minimal, { bearer: 'not-a-key' });
    expect(res.statusCode).toBe(401);
  });
});

describe('the record handler', () => {
  /** A request the access hook admitted with this identity. */
  const admitted = (identity: Partial<Identity>) =>
    ({
      access: {
        entry: 'record',
        class: 'insider',
        identity: { name: values.INSIDER, seed: 's', scopes: [], ...identity },
      },
    }) as unknown as FastifyRequest;

  it("stamps a grant's record via: 'grant'", async () => {
    await recordHandlers.record(
      { body: input } as never,
      admitted({ kind: 'grant', email: values.INSIDER }),
    );
    expect(recordStdinSchema.parse(queued())).toEqual(
      stdinEvent.valid.recordByGrant,
    );
  });

  it.each([
    ['a session', { kind: 'session', email: values.INSIDER }],
    ['an MCP key without an email', { kind: 'mcpKey' }],
  ] as const)('refuses %s (defence in depth)', async (_case, identity) => {
    await expect(
      recordHandlers.record({ body: minimal } as never, admitted(identity)),
    ).rejects.toMatchObject({
      code: 'SERVER_FORBIDDEN',
      message: bearerRequiredError('write'),
    });
    expect(enqueue).not.toHaveBeenCalled();
  });
});
