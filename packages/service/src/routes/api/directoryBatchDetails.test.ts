/**
 * Sorting by name or type needs only the names, so `browse` looks up
 * details (size, dates, subfolder counts) for the returned batch only
 * (Decision 40, next-file-operations.md Speed; T30, #351 finding 17);
 * sorting by size or modified reads every entry's details.
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { MACHINE_SEED, makeRuntimeConfig } from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';
import { computeInsiderKey } from '../../util/crypto.js';

const config = makeRuntimeConfig();
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dir-batch-'));
const dir = path.join(tmpRoot, 'r');
const COUNT = 40;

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

let app: FastifyInstance;
const key = computeInsiderKey(MACHINE_SEED);

beforeAll(async () => {
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < COUNT; i++)
    fs.writeFileSync(path.join(dir, `f${String(i).padStart(2, '0')}.md`), 'x');
  app = testApp();
  await app.register(async (api) => {
    addAccessHook(api);
    await api.register(catalogRoutes(directoryHandlers));
  });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

/** The entries of the folder whose details one listing looked up. */
async function statted(query: string): Promise<number> {
  const stat = vi.spyOn(fsp, 'stat');
  try {
    const res = await app.inject({
      method: 'GET',
      url: `/api/path/r?k=${key}&${query}`,
    });
    expect(res.statusCode).toBe(200);
    const inFolder = new Set(
      stat.mock.calls
        .map(([p]) => String(p))
        .filter((p) => path.dirname(p) === dir),
    );
    return inFolder.size;
  } finally {
    stat.mockRestore();
  }
}

describe('browse details', () => {
  it.each(['name', 'type'])(
    'sorted by %s, looks up the returned batch only',
    async (sort) => {
      expect(await statted(`sort=${sort}&limit=3`)).toBe(3);
    },
  );

  it('sorted by size, reads every entry', async () => {
    expect(await statted('sort=size&limit=3')).toBe(COUNT);
  });
});
