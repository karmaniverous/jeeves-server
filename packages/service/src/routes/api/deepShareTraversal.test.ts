import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { type FastifyInstance, type FastifyRequest } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  INSIDER_SEED,
  makeRuntimeConfig,
  scopes,
} from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';
import { computeDeepShareKey } from '../../util/crypto.js';

const SCOPED_SEED = 'scoped-insider-seed-0123456789';
const config = makeRuntimeConfig({
  extraInsiders: [
    {
      email: 'scoped@example.com',
      seed: SCOPED_SEED,
      scopes: scopes(['/r/docs/a.md', '/r/docs/sub']),
      keyCreatedAt: null,
    },
  ],
});

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'deep-share-'));
const tree = [
  'r/docs/a.md',
  'r/docs/x.md',
  'r/docs/sub/b.md',
  'r/docs/sub/deeper/c.md',
  'r/docsx/secret.md',
];
for (const rel of tree) {
  const file = path.join(tmpRoot, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `# ${rel}\n`);
}

vi.mock('../../config/index.js', () => ({
  getConfig: () => config,
  resetConfig: vi.fn(),
}));
vi.mock('../../util/platform.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getRoots: () => [],
  urlPathToFs: (urlPath: string) =>
    path.join(tmpRoot, ...urlPath.replace(/^\/+/u, '').split('/')),
  fsPathToUrl: (fsPath: string) =>
    '/' + path.relative(tmpRoot, fsPath).split(path.sep).join('/'),
  breadcrumbParts: () => [],
}));

const { addAccessHook } = await import('../../api/accessHook.js');
const { directoryHandlers } = await import('./directory.js');
const { encodeStack } = await import('../../services/deepShareStack.js');

let app: FastifyInstance;
const echo = (request: FastifyRequest) => ({
  accessMode: request.accessMode ?? null,
});

beforeAll(async () => {
  app = testApp();
  await app.register(async (api) => {
    addAccessHook(api);
    api.get('/api/file/*', echo);
    api.get('/api/raw/*', echo);
    api.get('/api/events', echo);
    api.get('/api/search/facets', echo);
    await api.register(catalogRoutes(directoryHandlers));
  });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

const SHARED = '/r/docs/a.md';

/** Deep link query for `target` reached through `stack`. */
function deepQuery(
  target: string,
  stack: string[],
  depth: number,
  dirs: boolean,
  seed = INSIDER_SEED,
): string {
  const s = encodeStack(stack);
  const k = computeDeepShareKey(seed, target, { depth, dirs, stack: s });
  return `k=${k}&d=${String(depth)}&dirs=${dirs ? '1' : '0'}&s=${s}`;
}

interface Listing {
  entries: { name: string; shareUrl?: string | null }[];
}

const get = (url: string) => app.inject(url);

/** Content API URL for a share URL (the `/browse/` prefix becomes `/api/<route>/`). */
const apiUrl = (shareUrl: string, route: 'file' | 'path') =>
  shareUrl.replace(/^\/browse\//u, `/api/${route}/`);

describe('directory reached via a dirs=1 link', () => {
  const subQuery = deepQuery('/r/docs/sub', [SHARED, '/r/docs/sub'], 2, true);

  it.each([
    ['an entry with the directory key', '/api/file/r/docs/sub/b.md'],
    ['a grandchild with the directory key', '/api/file/r/docs/sub/deeper/c.md'],
    ['a sibling of the directory', '/api/file/r/docs/x.md'],
    ['the parent directory', '/api/path/r/docs'],
    ['a prefix sibling', '/api/file/r/docsx/secret.md'],
    ['raw bytes of an entry', '/api/raw/r/docs/sub/b.md'],
  ])(
    'refuses %s',
    {
      meta: {
        harm: 'access',
        catches: 'A link shared for one folder opens others.',
      },
    },
    async (_label, url) => {
      expect((await get(`${url}?${subQuery}`)).statusCode).toBe(401);
    },
  );

  it(
    'consumes depth per hop: a subdirectory listing at depth 0 has no links',
    {
      meta: {
        harm: 'access',
        catches:
          'A link that was limited in depth opens folders below that depth.',
      },
    },
    async () => {
      const { entries } = (
        await get(`/api/path/r/docs/sub?${subQuery}`)
      ).json<Listing>();
      const deeper = entries.find((e) => e.name === 'deeper');
      const res = await get(apiUrl(deeper?.shareUrl ?? '', 'path'));
      expect(res.statusCode).toBe(200);
      const inner = res.json<Listing>().entries;
      expect(inner.map((e) => e.name)).toEqual(['c.md']);
      expect(inner[0]?.shareUrl).toBeNull();
    },
  );
});

describe('dirs=0', () => {
  it(
    'refuses a directory reached by a hop',
    {
      meta: {
        harm: 'access',
        catches: 'A link shared without folders lists folders all the same.',
      },
    },
    async () => {
      const q = deepQuery('/r/docs/sub', [SHARED, '/r/docs/sub'], 2, false);
      expect((await get(`/api/path/r/docs/sub?${q}`)).statusCode).toBe(401);
    },
  );
});

describe('path handling', () => {
  it(
    "checks the sharer's scopes against the requested path",
    {
      meta: {
        harm: 'access',
        catches:
          'A link opens files that the person who shared it may not see.',
      },
    },
    async () => {
      const q = deepQuery(
        '/r/docs/x.md',
        [SHARED, '/r/docs/x.md'],
        2,
        true,
        SCOPED_SEED,
      );
      expect((await get(`/api/file/r/docs/x.md?${q}`)).statusCode).toBe(401);
    },
  );
});
