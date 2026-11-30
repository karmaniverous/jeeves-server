/**
 * #282: share-for outsider links verify at every depth, including depth 0
 * (which used to omit `d`, so the deep key was never recognised).
 * Real access hook and HMAC keys end to end.
 *
 * @packageDocumentation
 */

import { type FastifyInstance, type FastifyRequest } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  INSIDER_EMAIL,
  MACHINE_SEED,
  makeRuntimeConfig,
  scopes,
} from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';
import { computeInsiderKey } from '../../util/crypto.js';

const SCOPED_MACHINE_SEED = 'scoped-machine-seed-0123456789';
const config = makeRuntimeConfig({
  extraKeys: [
    {
      name: 'scoped',
      seed: SCOPED_MACHINE_SEED,
      scopes: scopes(['/r/other/**']),
    },
  ],
  extraInsiders: [
    {
      email: 'bob@example.com',
      seed: 'bob-seed-0123456789',
      scopes: scopes(['/r/other/**']),
      keyCreatedAt: null,
    },
  ],
});

vi.mock('../../config/index.js', () => ({
  getConfig: () => config,
  resetConfig: vi.fn(),
}));
vi.mock('../../util/configPersist.js', () => ({
  writeInsiderSeedToConfig: vi.fn(),
}));

const { addAccessHook } = await import('../../api/accessHook.js');
const { sharingHandlers } = await import('./sharing.js');
const { shareForHandlers } = await import('./shareFor.js');

let app: FastifyInstance;

beforeAll(async () => {
  app = testApp();
  await app.register(async (api) => {
    addAccessHook(api);
    api.get('/api/file/*', (request: FastifyRequest) => ({
      accessMode: request.accessMode ?? null,
      path: '/' + (request.params as { '*': string })['*'],
    }));
    await api.register(
      catalogRoutes({ ...sharingHandlers, ...shareForHandlers }),
    );
  });
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

const DOC = '/r/docs/a.md';

/** Create a share-for link for an outsider audience. */
async function shareFor(body: Record<string, unknown>): Promise<URL> {
  const res = await app.inject({
    method: 'POST',
    url: `/api/util/share-for?k=${computeInsiderKey(MACHINE_SEED)}`,
    payload: { path: DOC, insiders: ['outsider@example.com'], ...body },
  });
  expect(res.statusCode).toBe(200);
  const json = res.json<{ url: string; type: string }>();
  expect(json.type).toBe('outsider-share');
  // Relative without publicUrl (no publicUrl): resolve against a dummy base.
  return new URL(json.url, 'http://relative.invalid');
}

describe('share-for outsider links (#282)', () => {
  it.each([
    ['depth omitted', {}, '0'],
    ['depth 0 with dirs', { depth: 0, dirs: true }, '0'],
    ['depth 2', { depth: 2 }, '2'],
  ])('%s: link carries d and opens the shared file', async (_l, body, d) => {
    const url = await shareFor(body);
    expect(url.searchParams.get('d')).toBe(d);

    const res = await app.inject(`/api/file${DOC}${url.search}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ accessMode: 'outsider', path: DOC });
  });
});

describe('share-for insider links', () => {
  it('percent-encodes each segment and resolves to the file', async () => {
    const target = '/r/sub dir/50% #1.md';
    const res = await app.inject({
      method: 'POST',
      url: `/api/util/share-for?k=${computeInsiderKey(MACHINE_SEED)}`,
      payload: { path: target, insiders: [INSIDER_EMAIL] },
    });
    expect(res.statusCode).toBe(200);
    const json = res.json<{ url: string; type: string }>();
    expect(json).toEqual({
      url: '/browse/r/sub%20dir/50%25%20%231.md',
      type: 'insider',
    });

    const url = new URL(json.url, 'http://relative.invalid');
    expect(url.hash).toBe('');
    const file = url.pathname.slice('/browse'.length);
    const opened = await app.inject(
      `/api/file${file}?k=${computeInsiderKey(MACHINE_SEED)}`,
    );
    expect(opened.statusCode).toBe(200);
    expect(opened.json()).toEqual({ accessMode: 'insider', path: target });
  });
});

describe('share-for blocked paths', () => {
  it("blocks a path outside the sharer's scopes", async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/util/share-for?k=${computeInsiderKey(SCOPED_MACHINE_SEED)}`,
      payload: { path: DOC, insiders: [INSIDER_EMAIL] },
    });
    expect(res.json()).toEqual({
      url: null,
      type: 'blocked',
      reason: 'Sharer does not have access to this path',
      blocked: [],
    });
  });

  it("blocks an insider audience whose scopes don't cover the path", async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/util/share-for?k=${computeInsiderKey(MACHINE_SEED)}`,
      payload: { path: DOC, insiders: [INSIDER_EMAIL, 'bob@example.com'] },
    });
    expect(res.json()).toMatchObject({
      type: 'blocked',
      blocked: ['bob@example.com'],
    });
  });
});
