/**
 * The access hook beyond the class matrix: public entries resolve identity opportunistically, the key-exchange and webhook entries verify their machine seed and event key, `..` segments, percent-encoded URLs (checked as the route Fastify matched), what the hook records on the request, and the routes outside the catalog scope (untouched) or inside it (fail closed). Real hook, HMAC keys and sessions; echo handlers.
 *
 * @packageDocumentation
 */

import cookie from '@fastify/cookie';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { signEventKey } from '../auth/eventKeys.js';
import { COOKIE_NAME, createSessionCookie } from '../auth/session.js';
import {
  INSIDER_EMAIL,
  INSIDER_SEED,
  MACHINE_SEED,
  makeRuntimeConfig,
  scopes,
} from '../testing/authFixture.js';
import { MASKED_500, serverError, testApp } from '../testing/testApp.js';
import { computeInsiderKey, computePathKey } from '../util/crypto.js';

const SECRET = 's'.repeat(64);
const SCOPED_MACHINE_SEED = 'scoped-machine-seed-0123456789';

const config = makeRuntimeConfig({
  extraKeys: [
    { name: 'scoped', seed: SCOPED_MACHINE_SEED, scopes: scopes(['/r/**']) },
  ],
  overrides: { sessionSecret: SECRET },
});

vi.mock('../config/index.js', () => ({ getConfig: () => config }));

const { addAccessHook, isAdmin } = await import('./accessHook.js');
const { machineSeedOf } = await import('../routes/keys.js');

const echo = (request: FastifyRequest) => ({
  access: request.access ?? null,
  accessMode: request.accessMode ?? null,
  authSeed: request.authSeed ?? null,
  insiderEmail: request.insiderEmail ?? null,
  keyAge: request.keyAge,
  authMatchedPath: request.authMatchedPath,
  admin: isAdmin(request),
});

let app: FastifyInstance;

beforeAll(async () => {
  app = testApp();
  await app.register(cookie);
  // As production: the hook guards a child scope of catalog routes only.
  await app.register((child, _options, done) => {
    addAccessHook(child);
    child.get('/api/auth/status', echo);
    child.get('/insider-key', echo);
    child.post('/event', echo);
    child.get('/api/file/*', echo);
    child.get('/api/path/*', echo);
    child.post('/api/util/share-for', echo);
    child.get('/config', echo);
    child.get('/not-an-entry', echo);
    done();
  });
  app.get('/browse/*', echo);
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

const sessionCookie = {
  [COOKIE_NAME]: createSessionCookie(INSIDER_EMAIL, SECRET),
};

describe('public entries', () => {
  it('admit a caller without credentials', async () => {
    const res = await app.inject('/api/auth/status');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      access: { entry: 'authStatus', class: 'public' },
      accessMode: null,
      admin: false,
    });
  });

  it.each([
    ['an invalid key', 'k=nope'],
    [
      'an insider-seed key (no loginSeedKey)',
      `k=${computeInsiderKey(INSIDER_SEED)}`,
    ],
    ['a share key', `k=${computePathKey(INSIDER_SEED, '/r/a.md')}`],
  ])('never fail on %s, resolving no identity', async (_label, query) => {
    const res = await app.inject(`/api/auth/status?${query}`);
    expect(res.statusCode).toBe(200);
    expect(res.json<{ access: object }>().access).toEqual({
      entry: 'authStatus',
      class: 'public',
    });
  });

  it('resolve a session as an admin identity', async () => {
    const res = await app.inject({
      url: '/api/auth/status',
      cookies: sessionCookie,
    });
    expect(res.json()).toMatchObject({
      access: { identity: { kind: 'session', name: INSIDER_EMAIL } },
      accessMode: 'insider',
      insiderEmail: INSIDER_EMAIL,
      keyAge: null,
      admin: true,
    });
  });

  it('resolve a scoped machine key, not an admin', async () => {
    const res = await app.inject(
      `/api/auth/status?k=${computeInsiderKey(SCOPED_MACHINE_SEED)}`,
    );
    expect(res.json()).toMatchObject({
      access: { identity: { kind: 'machineKey', name: 'scoped' } },
      authSeed: SCOPED_MACHINE_SEED,
      insiderEmail: null,
      admin: false,
    });
  });
});

describe('machineSeed entries', () => {
  it('admit the raw machine seed in X-API-Key', async () => {
    const res = await app.inject({
      url: '/insider-key',
      headers: { 'x-api-key': MACHINE_SEED },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      access: { class: 'machineSeed', keyName: 'machine' },
      authSeed: MACHINE_SEED,
    });
  });

  it.each([
    ['no header', {}, 'X-API-Key header required'],
    ['a wrong seed', { 'x-api-key': 'wrong' }, 'Invalid API key'],
    ['an insider seed', { 'x-api-key': INSIDER_SEED }, 'Invalid API key'],
  ])('refuse %s', async (_label, headers, error) => {
    const res = await app.inject({
      url: `/insider-key?k=${computeInsiderKey(MACHINE_SEED)}`,
      headers,
    });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual(serverError('SERVER_UNAUTHORIZED', error));
  });
});

describe('machineSeedOf', () => {
  it('refuses a request the hook matched no machine seed for', () => {
    expect(() => machineSeedOf({} as FastifyRequest)).toThrow(
      'X-API-Key header required',
    );
  });
});

describe('eventKey entries', () => {
  it("admit an unscoped insider's event link (Decision 74)", async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/event?k=${signEventKey(INSIDER_SEED)}`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      access: { class: 'eventKey', keyName: INSIDER_EMAIL },
    });
  });

  it.each([
    ['a machine path key for /event', computePathKey(MACHINE_SEED, '/event')],
    ['an unscoped machine insider key', computeInsiderKey(MACHINE_SEED)],
  ])('admit %s', async (_label, key) => {
    const res = await app.inject({ method: 'POST', url: `/event?k=${key}` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      access: { class: 'eventKey', keyName: 'machine' },
    });
  });

  it.each([
    ['no key', ''],
    [
      'a scoped machine insider key',
      `?k=${computeInsiderKey(SCOPED_MACHINE_SEED)}`,
    ],
    [
      'an insider path key for another path',
      `?k=${computePathKey(INSIDER_SEED, '/r/a.md')}`,
    ],
    // Share keys: a share of a root named `event`, or of everything.
    [
      'an insider share of /event',
      `?k=${computePathKey(INSIDER_SEED, '/event')}`,
    ],
    [
      'an insider share of everything',
      `?k=${computePathKey(INSIDER_SEED, '')}`,
    ],
  ])('refuse %s', async (_label, query) => {
    const res = await app.inject({ method: 'POST', url: `/event${query}` });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual(
      serverError('SERVER_UNAUTHORIZED', 'Unauthorized'),
    );
  });
});

describe('content paths', () => {
  it('refuse a .. segment before any credential', async () => {
    const res = await app.inject({
      url: '/api/file/r%2F..%2Fsecret.md',
      cookies: sessionCookie,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual(
      serverError('SERVER_INVALID_PATH', 'Invalid path'),
    );
  });

  it('record the ancestor a share key matched', async () => {
    const res = await app.inject(
      `/api/file/r/docs/a.md?k=${computePathKey(INSIDER_SEED, '/r/docs')}`,
    );
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      accessMode: 'outsider',
      authSeed: INSIDER_SEED,
      authMatchedPath: '/r/docs',
      admin: false,
    });
  });

  it('record a session with its key age', async () => {
    const res = await app.inject({
      url: '/api/path/r',
      cookies: sessionCookie,
    });
    expect(res.json()).toMatchObject({
      access: { entry: 'browse', class: 'navigation' },
      accessMode: 'insider',
      keyAge: null,
    });
  });
});

describe('loginSeedKey entries', () => {
  it('record the insider-seed key as an identity with its email', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/util/share-for?k=${computeInsiderKey(INSIDER_SEED)}`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      access: { identity: { kind: 'loginSeedKey', name: INSIDER_EMAIL } },
      insiderEmail: INSIDER_EMAIL,
      authSeed: INSIDER_SEED,
    });
  });
});

describe('percent-encoded URLs', () => {
  it.each([
    ['/%63onfig', 'config'],
    ['/%61pi/file/r/a.md', 'fileContent'],
    ['/api/%66ile/r/a.md', 'fileContent'],
    ['/api/path/%72', 'browse'],
  ])('%s is checked as the entry it reaches (%s)', async (url) => {
    const res = await app.inject(url);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual(
      serverError('SERVER_UNAUTHORIZED', 'Unauthorized'),
    );
  });

  it('refuse an encoded .. segment', async () => {
    const res = await app.inject({
      url: '/%61pi/file/r/%2e%2e%2Fsecret.md',
      cookies: sessionCookie,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json<{ code: string }>().code).toBe('SERVER_INVALID_PATH');
  });
});

describe('routes outside the catalog', () => {
  it('pass browser routes, outside the catalog scope, untouched', async () => {
    const res = await app.inject('/browse/r/a.md');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ access: null, accessMode: null });
  });

  it('fail closed inside the catalog scope', async () => {
    const res = await app.inject({
      url: '/not-an-entry',
      cookies: sessionCookie,
    });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual(MASKED_500);
  });

  it('leave unregistered catalog URLs to the 404 handler', async () => {
    const res = await app.inject('/api/search/facets');
    expect(res.statusCode).toBe(404);
  });
});
