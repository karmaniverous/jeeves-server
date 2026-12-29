import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { type FastifyInstance, type FastifyRequest } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { MACHINE_SEED, makeRuntimeConfig } from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';
import { computeInsiderKey } from '../../util/crypto.js';

const config = makeRuntimeConfig();

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dir-share-'));
for (const rel of [
  'r/docs/a.md',
  'r/docs/sub/b.md',
  'r/docs/sub/deeper/c.md',
  'r/other.md',
]) {
  const file = path.join(tmpRoot, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `# ${rel}\n`);
}

vi.mock('../../config/index.js', () => ({
  getConfig: () => config,
  resetConfig: vi.fn(),
}));
vi.mock('../../util/configPersist.js', () => ({
  writeInsiderSeedToConfig: vi.fn(),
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
const { sharingHandlers } = await import('./sharing.js');
const { shareForHandlers } = await import('./shareFor.js');

let app: FastifyInstance;

beforeAll(async () => {
  app = testApp();
  await app.register(async (api) => {
    addAccessHook(api);
    api.get('/api/file/*', (request: FastifyRequest) => ({
      accessMode: request.accessMode ?? null,
    }));
    await api.register(catalogRoutes(directoryHandlers));
    await api.register(
      catalogRoutes({ ...sharingHandlers, ...shareForHandlers }),
    );
  });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

const DIR = '/r/docs';
const machineKey = computeInsiderKey(MACHINE_SEED);

/** Share `DIR` via `POST /api/share`; returns the share URL's query. */
async function share(body: Record<string, unknown>): Promise<URL> {
  const res = await app.inject({
    method: 'POST',
    url: `/api/share?k=${machineKey}`,
    payload: { path: DIR, ...body },
  });
  expect(res.statusCode).toBe(200);
  return new URL(res.json<{ url: string }>().url, 'http://relative.invalid');
}

/** Share `DIR` with an outsider via `share-for`. */
async function shareFor(body: Record<string, unknown>): Promise<URL> {
  const res = await app.inject({
    method: 'POST',
    url: `/api/util/share-for?k=${machineKey}`,
    payload: { path: DIR, insiders: ['outsider@example.com'], ...body },
  });
  expect(res.statusCode).toBe(200);
  const json = res.json<{ url: string; type: string }>();
  expect(json.type).toBe('outsider-share');
  return new URL(json.url, 'http://relative.invalid');
}

describe.each([
  ['POST /api/share', share],
  ['share-for', shareFor],
])('%s: plain directory share (no depth, no dirs)', (_label, create) => {
  it(
    'does not open anything outside the directory',
    {
      meta: {
        harm: 'access',
        catches: 'A link to a folder opens files outside it.',
      },
    },
    async () => {
      const url = await create({});
      const res = await app.inject(`/api/file/r/other.md${url.search}`);
      expect(res.statusCode).toBe(401);
    },
  );
});

describe.each([
  ['POST /api/share', share],
  ['share-for', shareFor],
])('%s: deep directory share with depth', (_label, create) => {
  it.each([
    ['an entry', '/api/file/r/docs/a.md'],
    ['a grandchild', '/api/file/r/docs/sub/deeper/c.md'],
    ['the parent directory', '/api/path/r'],
    ['a sibling', '/api/file/r/other.md'],
  ])(
    'refuses %s with the directory key',
    {
      meta: {
        harm: 'access',
        catches: 'A link limited in depth opens everything below it.',
      },
    },
    async (_l, target) => {
      const url = await create({ depth: 2 });
      expect((await app.inject(`${target}${url.search}`)).statusCode).toBe(401);
    },
  );
});
