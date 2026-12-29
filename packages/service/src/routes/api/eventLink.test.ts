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
  makeRuntimeConfig,
  scopes,
} from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';
import {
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
  it(
    'never accepts an expired event key',
    {
      meta: {
        harm: 'access',
        catches: 'A link for sending events works after it has expired.',
      },
    },
    async () => {
      const exp = String(Date.now() - 1);
      const key = signEventKey(INSIDER_SEED, exp);
      expect((await post(`/event?k=${key}&exp=${exp}`)).statusCode).toBe(401);
    },
  );

  it(
    "stops working when the insider's key is rotated",
    {
      meta: {
        harm: 'access',
        catches:
          "A link for sending events works after its maker's key was replaced.",
      },
    },
    async () => {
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
    },
  );
});

describe('POST /event keys (#298)', () => {
  it.each([
    ['a share of a root named event', '/event'],
    ['a share of everything', ''],
  ])(
    "refuses an insider's %s",
    {
      meta: {
        harm: 'access',
        catches:
          "A person's own key, or a page link, can start commands on the host.",
      },
    },
    async (_label, sharePath) => {
      const key = computePathKey(INSIDER_SEED, sharePath);
      expect((await post(`/event?k=${key}`)).statusCode).toBe(401);
      const exp = String(Date.now() + 60_000);
      const expiring = computeOutsiderKeyWithExpiry(
        INSIDER_SEED,
        sharePath,
        exp,
      );
      expect((await post(`/event?k=${expiring}&exp=${exp}`)).statusCode).toBe(
        401,
      );
    },
  );
});
