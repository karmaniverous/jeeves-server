/**
 * `browse` in batches (Decision 40), through the real access hook and handler over a temporary folder: `limit` batches joined by `nextCursor` never skip or repeat a row, also when the folder changes between batches.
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
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dir-listing-'));
const dir = path.join(tmpRoot, 'r');

/** Files: name, size, modified day of January 2026. */
const FILES: [string, number, number][] = [
  ['zeta.md', 30, 3],
  ['alpha.TXT', 10, 5],
  ['Beta.md', 20, 1],
  ['gamma', 5, 4],
  ['notes.markdown', 40, 2],
];
const FOLDERS = ['A.dir', 'b-dir'];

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
  for (const name of FOLDERS)
    fs.mkdirSync(path.join(dir, name), { recursive: true });
  for (const [name, size, day] of FILES) {
    const file = path.join(dir, name);
    fs.writeFileSync(file, 'x'.repeat(size));
    const modified = new Date(Date.UTC(2026, 0, day, 12));
    fs.utimesSync(file, modified, modified);
  }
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

/** One batch: its names, and the cursor of the next. */
async function batch(query: string) {
  const res = await app.inject({
    method: 'GET',
    url: `/api/path/r?k=${key}&${query}`,
  });
  expect(res.statusCode).toBe(200);
  const { entries, nextCursor } = res.json<{
    entries: { name: string }[];
    nextCursor?: string;
  }>();
  return { names: entries.map((e) => e.name), nextCursor };
}

/** The batches from a cursor on (from the first without one). */
async function batchesFrom(query: string, cursor?: string) {
  const batches: string[][] = [];
  let next = cursor;
  do {
    const { names, nextCursor } = await batch(
      next ? `${query}&cursor=${next}` : query,
    );
    batches.push(names);
    next = nextCursor;
  } while (next);
  return batches;
}

describe(
  'browse batches',
  {
    meta: {
      harm: 'silent-failure',
      catches:
        'A file at the edge of a batch is missing from the list, or in it twice, and nothing says so.',
    },
  },
  () => {
    it.each([
      'sort=name',
      'sort=size&order=desc',
      'sort=modified',
      'sort=type',
    ])('limit=2 joins every row once, in order (%s)', async (query) => {
      const whole = (await batch(query)).names;
      const batches = await batchesFrom(`${query}&limit=2`);
      expect(batches.map((names) => names.length)).toEqual([2, 2, 2, 1]);
      expect(batches.flat()).toEqual(whole);
    });

    it('neither skips nor repeats a row when the folder changes between batches', async () => {
      const first = await batch('limit=3');
      expect(first.names).toEqual(['A.dir', 'b-dir', 'alpha.TXT']);
      fs.writeFileSync(path.join(dir, 'aaa.md'), 'new before the cursor');
      fs.writeFileSync(path.join(dir, 'zzz.md'), 'new after the cursor');
      fs.renameSync(
        path.join(dir, 'alpha.TXT'),
        path.join(tmpRoot, 'alpha.TXT'),
      );
      const rest = await batchesFrom('limit=3', first.nextCursor);
      expect(rest.flat()).toEqual([
        'Beta.md',
        'gamma',
        'notes.markdown',
        'zeta.md',
        'zzz.md',
      ]);
    });
  },
);
