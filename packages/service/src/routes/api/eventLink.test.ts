// @vitest-environment node
/**
 * #298 (Decision 74): an admin signs the event gateway URL with their own
 * key (`POST /api/event-link`), optionally expiring; `/event` accepts it
 * until it expires or the key is rotated, and accepts no scoped insider's
 * key and no share key (event links are signed with a derived seed);
 * `authStatus` tells the web UI who is an admin.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import cookie from '@fastify/cookie';
import { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { COOKIE_NAME, createSessionCookie } from '../../auth/session.js';
import { INTERNAL_KEY_NAME } from '../../config/types.js';
import {
  INSIDER_EMAIL,
  INSIDER_SEED,
  MACHINE_SEED,
  makeRuntimeConfig,
  scopes,
} from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { serverError, testApp } from '../../testing/testApp.js';
import {
  computeInsiderKey,
  computeOutsiderKeyWithExpiry,
  computePathKey,
} from '../../util/crypto.js';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'event-link-'));
const SESSION_SECRET = 's'.repeat(64);
const SCOPED_EMAIL = 'scoped@example.com';
const SCOPED_SEED = 'scoped-insider-seed-0123456789';
const SCOPED_MACHINE_SEED = 'scoped-machine-seed-0123456789';
const INTERNAL_SEED = 'internal-seed-0123456789';

const config = makeRuntimeConfig({
  extraKeys: [
    {
      name: 'scoped-machine',
      seed: SCOPED_MACHINE_SEED,
      scopes: scopes(['/r/**']),
    },
    { name: INTERNAL_KEY_NAME, seed: INTERNAL_SEED, scopes: null },
  ],
  extraInsiders: [
    {
      email: SCOPED_EMAIL,
      seed: SCOPED_SEED,
      scopes: scopes(['/**']),
      keyCreatedAt: null,
    },
  ],
  overrides: { sessionSecret: SESSION_SECRET },
});

const enqueue = vi.hoisted(() => vi.fn());
vi.mock('../../config/index.js', () => ({
  getConfig: () => config,
  resetConfig: vi.fn(),
}));
vi.mock('../../services/eventLog.js', () => ({
  logEvent: vi.fn(),
  getRecentEvents: () => [],
}));
vi.mock('../../services/eventQueue.js', () => ({
  enqueue,
  appendEvent: vi.fn(),
}));

const { addAccessHook } = await import('../../api/accessHook.js');
const { signEventKey } = await import('../../auth/eventKeys.js');
const { eventsHandlers } = await import('./events.js');
const { authStatusHandlers } = await import('./auth-status.js');
const { eventHandlers } = await import('../event.js');

let app: FastifyInstance;

beforeAll(async () => {
  app = testApp();
  await app.register(cookie);
  addAccessHook(app);
  await app.register(catalogRoutes(eventsHandlers));
  await app.register(catalogRoutes(authStatusHandlers));
  await app.register(catalogRoutes(eventHandlers));
  await app.ready();
});

afterAll(async () => {
  await app.close();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

const session = (email: string) => ({
  [COOKIE_NAME]: createSessionCookie(email, SESSION_SECRET),
});

/** `POST /api/event-link` as an insider session. */
const eventLink = (email: string, body: Record<string, unknown> = {}) =>
  app.inject({
    method: 'POST',
    url: '/api/event-link',
    cookies: session(email),
    payload: body,
  });

/** Post a webhook body to a (server-relative) event URL. */
const post = (url: string) =>
  app.inject({ method: 'POST', url, payload: { kind: 'x' } });

describe('POST /api/event-link (#298)', () => {
  it("signs /event with an unscoped insider's own seed", async () => {
    const res = await eventLink(INSIDER_EMAIL);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      url: `/event?k=${signEventKey(INSIDER_SEED)}`,
      exp: null,
    });
    expect((await post(res.json<{ url: string }>().url)).statusCode).toBe(200);
  });

  it('signs an expiring link that /event accepts until it expires', async () => {
    const exp = String(Date.now() + 60_000);
    const res = await eventLink(INSIDER_EMAIL, { expiry: exp });
    const { url } = res.json<{ url: string; exp: string }>();
    expect(res.json()).toEqual({
      url: `/event?k=${signEventKey(INSIDER_SEED, exp)}&exp=${exp}`,
      exp,
    });
    expect((await post(url)).statusCode).toBe(200);
    // The same key without its expiry, or with another one, is refused.
    expect((await post(url.replace(/&exp=\d+$/, ''))).statusCode).toBe(401);
    expect((await post(url.replace(/exp=\d+$/, 'exp=1'))).statusCode).toBe(401);
  });

  it('never accepts an expired event key', async () => {
    const exp = String(Date.now() - 1);
    const key = signEventKey(INSIDER_SEED, exp);
    expect((await post(`/event?k=${key}&exp=${exp}`)).statusCode).toBe(401);
  });

  it("stops working when the insider's key is rotated", async () => {
    const { url } = (await eventLink(INSIDER_EMAIL)).json<{ url: string }>();
    expect((await post(url)).statusCode).toBe(200);
    const insider = config.resolvedInsiders.find(
      (ri) => ri.email === INSIDER_EMAIL,
    );
    if (!insider) throw new Error('fixture insider missing');
    const seed = insider.seed;
    insider.seed = 'rotated-insider-seed-0123456789';
    try {
      expect((await post(url)).statusCode).toBe(401);
      const fresh = (await eventLink(INSIDER_EMAIL)).json<{ url: string }>();
      expect((await post(fresh.url)).statusCode).toBe(200);
    } finally {
      insider.seed = seed;
    }
  });

  it('takes no depth or directories', async () => {
    const res = await eventLink(INSIDER_EMAIL, { depth: 2, dirs: true });
    expect(res.statusCode).toBe(400);
  });

  it('refuses an expiry that is not Unix milliseconds', async () => {
    const res = await eventLink(INSIDER_EMAIL, { expiry: 'tomorrow' });
    expect(res.statusCode).toBe(400);
  });

  it('refuses a scoped insider, even one scoped to everything', async () => {
    const res = await eventLink(SCOPED_EMAIL);
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual(
      serverError('SERVER_FORBIDDEN', 'Unscoped insider access required'),
    );
  });

  it('signs with an unscoped machine key too', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/event-link?k=${computeInsiderKey(MACHINE_SEED)}`,
      payload: {},
    });
    const { url } = res.json<{ url: string }>();
    expect(url).toBe(`/event?k=${signEventKey(MACHINE_SEED)}`);
    expect((await post(url)).statusCode).toBe(200);
  });
});

describe('POST /event keys (#298)', () => {
  it("refuses a scoped insider's key", async () => {
    expect(
      (await post(`/event?k=${signEventKey(SCOPED_SEED)}`)).statusCode,
    ).toBe(401);
  });

  it.each([
    ['a share of a root named event', '/event'],
    ['a share of everything', ''],
  ])("refuses an insider's %s", async (_label, sharePath) => {
    const key = computePathKey(INSIDER_SEED, sharePath);
    expect((await post(`/event?k=${key}`)).statusCode).toBe(401);
    const exp = String(Date.now() + 60_000);
    const expiring = computeOutsiderKeyWithExpiry(INSIDER_SEED, sharePath, exp);
    expect((await post(`/event?k=${expiring}&exp=${exp}`)).statusCode).toBe(
      401,
    );
  });

  it("still accepts a machine key's, as before", async () => {
    const key = computePathKey(MACHINE_SEED, '/event');
    expect((await post(`/event?k=${key}`)).statusCode).toBe(200);
  });

  it("refuses a key signed for another path (the old UI's link)", async () => {
    const key = computePathKey(INSIDER_SEED, '/r/a.md');
    expect((await post(`/event?k=${key}`)).statusCode).toBe(401);
  });
});

describe('authStatus isAdmin (#298)', () => {
  const status = async (init: { cookies?: Record<string, string> }) =>
    (
      await app.inject({ method: 'GET', url: '/api/auth/status', ...init })
    ).json<{ isAdmin?: boolean; isInsider: boolean }>();

  it('is true for an unscoped insider session', async () => {
    expect(await status({ cookies: session(INSIDER_EMAIL) })).toMatchObject({
      isInsider: true,
      isAdmin: true,
    });
  });

  it.each([
    ['an unscoped machine key', computeInsiderKey(MACHINE_SEED), true, true],
    [
      'a scoped machine key',
      computeInsiderKey(SCOPED_MACHINE_SEED),
      true,
      false,
    ],
    ['the _internal key', computeInsiderKey(INTERNAL_SEED), true, false],
    ['a path share key', computePathKey(INSIDER_SEED, '/r/a.md'), false, false],
  ])('for %s: insider %s, admin %s', async (_label, k, isInsider, isAdmin) => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/auth/status?path=/r/a.md&k=${k}`,
    });
    expect(res.json()).toMatchObject({ isInsider, isAdmin });
  });

  it('is false for a scoped insider session', async () => {
    expect(await status({ cookies: session(SCOPED_EMAIL) })).toMatchObject({
      isInsider: true,
      isAdmin: false,
    });
  });
});
