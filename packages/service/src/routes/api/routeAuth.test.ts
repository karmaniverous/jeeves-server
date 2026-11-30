/**
 * Route auth tightening: /api/resolve-path needs an identity whose scopes
 * cover the resolved path (#301), /api/events is only for identities with no
 * scopes configured, DELETE /api/export-cache is insider-only, share keys
 * never authenticate insider or admin routes, and stored event bodies are
 * capped. Real access hook and HMAC keys.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import cookie from '@fastify/cookie';
import { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { COOKIE_NAME, createSessionCookie } from '../../auth/session.js';
import { MAX_STORED_BODY_BYTES } from '../../config/types.js';
import {
  INSIDER_EMAIL,
  INSIDER_SEED,
  MACHINE_SEED,
  makeRuntimeConfig,
  scopes,
} from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { serverError, testApp } from '../../testing/testApp.js';
import { computeInsiderKey, computePathKey } from '../../util/crypto.js';
import { storedBody } from '../../util/eventBody.js';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'route-auth-'));
fs.mkdirSync(path.join(tmpRoot, 'r'), { recursive: true });
fs.writeFileSync(path.join(tmpRoot, 'r', 'a.md'), '# a\n');

const SESSION_SECRET = 's'.repeat(64);
const SCOPED_EMAIL = 'scoped@example.com';
const ALL_SCOPED_EMAIL = 'all-scoped@example.com';
const ALL_SCOPED_MACHINE_SEED = 'all-scoped-machine-seed-0123456789';
const R_SCOPED_MACHINE_SEED = 'r-scoped-machine-seed-0123456789';
const X_SCOPED_MACHINE_SEED = 'x-scoped-machine-seed-0123456789';
/** A machine key allowing one pattern. */
const machine = (name: string, seed: string, allow: string) => ({
  name,
  seed,
  scopes: scopes([allow]),
});
const config = makeRuntimeConfig({
  extraKeys: [
    machine('all-scoped-machine', ALL_SCOPED_MACHINE_SEED, '/**'),
    machine('r-scoped-machine', R_SCOPED_MACHINE_SEED, '/r/**'),
    machine('x-scoped-machine', X_SCOPED_MACHINE_SEED, '/x/**'),
  ],
  extraInsiders: [
    {
      email: SCOPED_EMAIL,
      seed: 'scoped-insider-seed-0123456789',
      scopes: scopes(['/r/**']),
      keyCreatedAt: null,
    },
    {
      email: ALL_SCOPED_EMAIL,
      seed: 'all-scoped-insider-seed-0123456789',
      scopes: scopes(['/**']),
      keyCreatedAt: null,
    },
  ],
  overrides: {
    publicUrl: 'https://docs.example.com',
    sessionSecret: SESSION_SECRET,
  },
});
const logEventMock = vi.hoisted(() => vi.fn());

vi.mock('../../config/index.js', () => ({
  getConfig: () => config,
  resetConfig: vi.fn(),
}));
vi.mock('../../services/eventLog.js', () => ({
  logEvent: logEventMock,
  getRecentEvents: () => [{ ts: 't', event: null, matched: false }],
}));
vi.mock('../../services/eventQueue.js', () => ({
  enqueue: vi.fn(),
  appendEvent: vi.fn(),
}));
vi.mock('../../services/exportCache.js', () => ({
  cacheExport: vi.fn(),
  getCachedExport: () => null,
  clearExportCache: () => 0,
  clearDiagramCacheForFile: () => 0,
  clearStandaloneDiagramCache: () => 0,
}));
vi.mock('../../services/diagramCache.js', () => ({
  getDiagramCacheDir: () => tmpRoot,
}));
/** What the mocked platform resolves a filesystem path to. */
const resolvedUrl = vi.hoisted(() => ({ current: '/r/a.md' }));
vi.mock('../../util/platform.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getRoots: () => [{ id: 'r', path: path.join(tmpRoot, 'r') }],
  urlPathToFs: (urlPath: string) =>
    path.join(tmpRoot, ...urlPath.replace(/^\/+/u, '').split('/')),
  fsPathToUrl: () => '/r/a.md',
  rootUrlOf: () => resolvedUrl.current,
}));

const { addAccessHook, UNSCOPED_INSIDER_REQUIRED_ERROR } =
  await import('../../api/accessHook.js');
const { resolvePathHandlers } = await import('./resolvePath.js');
const { eventsHandlers } = await import('./events.js');
const { INSIDER_REQUIRED_ERROR } = await import('./scopeGuard.js');
const { exportHandlers } = await import('./export.js');
const { eventHandlers } = await import('../event.js');

let app: FastifyInstance;

beforeAll(async () => {
  app = testApp({ bodyLimit: 4 * 1024 * 1024 });
  await app.register(cookie);
  addAccessHook(app);
  await app.register(async (api) => {
    await api.register(catalogRoutes(resolvePathHandlers));
    await api.register(catalogRoutes(eventsHandlers));
    await api.register(catalogRoutes(exportHandlers));
  });
  await app.register(catalogRoutes(eventHandlers));
  await app.ready();
});

afterAll(async () => {
  await app.close();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

const machineKey = computeInsiderKey(MACHINE_SEED);
const outsiderKey = (p: string) => computePathKey(INSIDER_SEED, p);

const UNAUTHORIZED = serverError('SERVER_UNAUTHORIZED', 'Unauthorized');

describe('GET /api/resolve-path', () => {
  const url = `/api/resolve-path?fsPath=${encodeURIComponent(path.join(tmpRoot, 'r', 'a.md'))}`;

  it('refuses requests without credentials', async () => {
    expect((await app.inject(url)).statusCode).toBe(401);
  });

  it.each([
    ['the route path', '/api/resolve-path'],
    ['the resolved path', '/r/a.md'],
  ])('refuses a share key for %s', async (_label, sharedPath) => {
    const res = await app.inject(`${url}&k=${outsiderKey(sharedPath)}`);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual(UNAUTHORIZED);
  });

  it('answers a machine key scoped to the resolved path (#301)', async () => {
    const res = await app.inject(
      `${url}&k=${computeInsiderKey(R_SCOPED_MACHINE_SEED)}`,
    );
    expect(res.statusCode).toBe(200);
    expect(res.json<{ browsePath: string }>().browsePath).toBe('r/a.md');
  });

  it('refuses a machine key scoped elsewhere', async () => {
    const res = await app.inject(
      `${url}&k=${computeInsiderKey(X_SCOPED_MACHINE_SEED)}`,
    );
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual(
      serverError('SERVER_OUT_OF_SCOPE', 'Path is outside your access scope'),
    );
  });

  it('answers 404 for a path on a drive that is not a root', async () => {
    resolvedUrl.current = '/q/a.md';
    try {
      const res = await app.inject(`${url}&k=${machineKey}`);
      expect(res.statusCode).toBe(404);
    } finally {
      resolvedUrl.current = '/r/a.md';
    }
  });

  it('answers a machine key', async () => {
    const res = await app.inject(`${url}&k=${machineKey}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      browsePath: 'r/a.md',
      browseUrl: '/browse/r/a.md',
      publicUrl: 'https://docs.example.com/browse/r/a.md',
    });
  });
});

describe('GET /api/events', () => {
  it('refuses requests without credentials', async () => {
    expect((await app.inject('/api/events')).statusCode).toBe(401);
  });

  it('refuses a share key that verifies for the route path', async () => {
    const res = await app.inject(`/api/events?k=${outsiderKey('/api/events')}`);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual(UNAUTHORIZED);
  });

  it("refuses a machine key scoped to allow '/**'", async () => {
    const res = await app.inject(
      `/api/events?k=${computeInsiderKey(ALL_SCOPED_MACHINE_SEED)}`,
    );
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual(
      serverError('SERVER_FORBIDDEN', UNSCOPED_INSIDER_REQUIRED_ERROR),
    );
  });

  it('answers an unscoped machine key', async () => {
    const res = await app.inject(`/api/events?k=${machineKey}`);
    expect(res.statusCode).toBe(200);
    expect(res.json<unknown[]>()).toHaveLength(1);
  });

  /** GET /api/events with an insider session for `email`. */
  const withSession = (email: string) =>
    app.inject({
      url: '/api/events',
      cookies: { [COOKIE_NAME]: createSessionCookie(email, SESSION_SECRET) },
    });

  it('answers an insider session with no scopes configured', async () => {
    expect(config.resolvedInsiders[0]?.scopes).toBeNull();
    expect((await withSession(INSIDER_EMAIL)).statusCode).toBe(200);
  });

  // Strict rule: any configured scopes refuse, even ones that allow everything.
  it.each([
    ['a path-scoped insider session', SCOPED_EMAIL],
    ["an insider session scoped to allow '/**'", ALL_SCOPED_EMAIL],
  ])('refuses %s', async (_label, email) => {
    const res = await withSession(email);
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual(
      serverError('SERVER_FORBIDDEN', UNSCOPED_INSIDER_REQUIRED_ERROR),
    );
  });
});

describe('DELETE /api/export-cache', () => {
  it('refuses an outsider share key for the file', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/export-cache/r/a.md?k=${outsiderKey('/r/a.md')}`,
    });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual(
      serverError('SERVER_INSIDER_REQUIRED', INSIDER_REQUIRED_ERROR),
    );
  });

  it('lets an insider clear the cache', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/export-cache/r/a.md?k=${machineKey}`,
    });
    expect(res.statusCode).toBe(200);
  });
});

describe('stored event bodies', () => {
  it('keeps bodies up to the cap untouched', () => {
    expect(storedBody('{"a":1}')).toEqual({ bodyPreview: '{"a":1}' });
  });

  it('truncates bodies over the cap and records the original length', () => {
    const json = JSON.stringify({ data: 'x'.repeat(MAX_STORED_BODY_BYTES) });
    const stored = storedBody(json);
    expect(stored.truncated).toBe(true);
    expect(stored.originalBytes).toBe(Buffer.byteLength(json));
    expect(Buffer.byteLength(stored.bodyPreview ?? '')).toBe(
      MAX_STORED_BODY_BYTES,
    );
  });

  it('never splits a multi-byte character at the cap', () => {
    const stored = storedBody('ab\u00e9', 3);
    expect(stored).toEqual({
      bodyPreview: 'ab',
      truncated: true,
      originalBytes: 4,
    });
  });

  it('logs an unmatched 300 KiB webhook body capped at 256 KiB', async () => {
    const payload = { blob: 'y'.repeat(300 * 1024) };
    const res = await app.inject({
      method: 'POST',
      url: `/event?k=${computePathKey(MACHINE_SEED, '/event')}`,
      payload,
    });
    expect(res.statusCode).toBe(200);
    const entry = logEventMock.mock.calls[0]?.[0] as {
      bodyPreview: string;
      truncated: boolean;
      originalBytes: number;
    };
    expect(entry.truncated).toBe(true);
    expect(entry.originalBytes).toBe(
      Buffer.byteLength(JSON.stringify(payload)),
    );
    expect(Buffer.byteLength(entry.bodyPreview)).toBe(MAX_STORED_BODY_BYTES);
  });
});
