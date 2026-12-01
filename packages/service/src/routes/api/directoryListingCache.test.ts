/**
 * The sorted-listing cache of `browse` (Decision 40, `browse.sortCacheSeconds`) through the real access hook and handlers over a temp folder: a size sort reuses the sizes it looked up while the cache is fresh, new files appear at once, and `fileWrite` and `fileMutate` drop the folder's cached details so the next sort sees the change.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { MACHINE_SEED, makeRuntimeConfig } from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';
import { computeInsiderKey } from '../../util/crypto.js';

const config = makeRuntimeConfig();
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dir-cache-'));
const dir = path.join(tmpRoot, 'c');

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
const { fileWriteHandlers } = await import('./fileWrite.js');
const { fileMutationHandlers } = await import('./fileMutations.js');

let app: FastifyInstance;
const key = computeInsiderKey(MACHINE_SEED);

/** Write a file of `size` bytes in the folder. */
const put = (name: string, size: number): void => {
  fs.writeFileSync(path.join(dir, name), 'x'.repeat(size));
};

beforeAll(async () => {
  fs.mkdirSync(dir, { recursive: true });
  put('a.md', 10);
  put('b.md', 20);
  put('c.md', 30);
  app = testApp();
  await app.register(async (api) => {
    addAccessHook(api);
    await api.register(
      catalogRoutes({
        ...directoryHandlers,
        ...fileWriteHandlers,
        ...fileMutationHandlers,
      }),
    );
  });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

/** The folder's names, largest first. */
async function bySize(): Promise<string[]> {
  const res = await app.inject({
    method: 'GET',
    url: `/api/path/c?k=${key}&sort=size&order=desc`,
  });
  expect(res.statusCode).toBe(200);
  return res.json<{ entries: { name: string }[] }>().entries.map((e) => e.name);
}

describe('the sorted-listing cache', () => {
  it('reuses looked-up sizes while fresh; new files appear at once', async () => {
    expect(await bySize()).toEqual(['c.md', 'b.md', 'a.md']);
    put('a.md', 100); // outside the server: cached size still used
    put('d.md', 50); // a new name is looked up
    expect(await bySize()).toEqual(['d.md', 'c.md', 'b.md', 'a.md']);
  });

  it('fileWrite drops the folder’s cached details', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: `/api/file/c/b.md?k=${key}`,
      payload: { content: 'y'.repeat(200) },
    });
    expect(res.statusCode).toBe(200);
    expect(await bySize()).toEqual(['b.md', 'a.md', 'd.md', 'c.md']);
  });

  it('fileMutate drops the folder’s cached details', async () => {
    put('c.md', 1000); // outside the server: cached size still used
    put('e.md', 1);
    expect((await bySize()).slice(0, 1)).toEqual(['b.md']);
    fs.writeFileSync(path.join(dir, 'e.md'), '- [ ] task\n'.repeat(400));
    const res = await app.inject({
      method: 'POST',
      url: `/api/file/c/e.md?k=${key}`,
      payload: { action: 'toggle-checkbox', index: 0, checked: true },
    });
    expect(res.statusCode).toBe(200);
    expect(await bySize()).toEqual(['e.md', 'c.md', 'b.md', 'a.md', 'd.md']);
  });
});
