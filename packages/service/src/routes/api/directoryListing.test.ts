/**
 * `browse` listing parameters (Decision 40) through the real access hook and handler over a temp folder: sort by name, size, modified and type (folders first, `desc` included), name and type filters, `limit` batches joined by `nextCursor` that never skip or repeat a row (also when the folder changes between batches), `total`, `extensions`, `modifiedAt`, 400 for a bad or foreign cursor and an out-of-range limit, and the 3.16 reply when no parameter is sent.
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
const day = (d: number) => new Date(Date.UTC(2026, 0, d, 12));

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
  for (const [name, size, d] of FILES) {
    const file = path.join(dir, name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, 'x'.repeat(size));
    fs.utimesSync(file, day(d), day(d));
  }
  fs.mkdirSync(path.join(dir, 'b-dir'));
  fs.writeFileSync(path.join(dir, 'b-dir', 'one.md'), '1');
  fs.writeFileSync(path.join(dir, 'b-dir', 'two.md'), '2');
  fs.mkdirSync(path.join(dir, 'A.dir'));
  fs.utimesSync(path.join(dir, 'A.dir'), day(9), day(9));
  fs.utimesSync(path.join(dir, 'b-dir'), day(8), day(8));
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

/** A listing reply. */
interface Listing {
  entries: { name: string; modifiedAt?: string; itemCount: number | null }[];
  nextCursor?: string;
  total?: number;
  extensions?: string[];
  code?: string;
}

/** GET the listing of `r` with a query string. */
async function list(query = '') {
  const res = await app.inject({
    method: 'GET',
    url: `/api/path/r?k=${key}${query ? `&${query}` : ''}`,
  });
  return { status: res.statusCode, body: res.json<Listing>() };
}

const names = (body: Listing) => body.entries.map((e) => e.name);

/** Every row of a listing, following `nextCursor` batch by batch. */
async function allBatches(query: string): Promise<string[]> {
  const seen: string[] = [];
  let cursor: string | undefined;
  do {
    const { status, body } = await list(
      `${query}${cursor ? `&cursor=${cursor}` : ''}`,
    );
    expect(status).toBe(200);
    seen.push(...names(body));
    cursor = body.nextCursor;
  } while (cursor);
  return seen;
}

const BY_NAME = [
  'A.dir',
  'b-dir',
  'alpha.TXT',
  'Beta.md',
  'gamma',
  'notes.markdown',
  'zeta.md',
];

describe('browse without listing parameters', () => {
  it('answers as in 3.16: every entry, no batch fields, no modifiedAt', async () => {
    const { body } = await list();
    expect(names(body)).toEqual(BY_NAME);
    expect(Object.keys(body)).toEqual([
      'path',
      'entries',
      'breadcrumbs',
      'isInsider',
    ]);
    expect(body.entries[0]).not.toHaveProperty('modifiedAt');
  });
});

describe('browse sorts', () => {
  it.each([
    ['sort=name', BY_NAME],
    ['sort=name&order=desc', ['b-dir', 'A.dir', ...BY_NAME.slice(2).reverse()]],
    [
      'sort=size&order=desc',
      [
        'b-dir',
        'A.dir',
        'notes.markdown',
        'zeta.md',
        'Beta.md',
        'alpha.TXT',
        'gamma',
      ],
    ],
    [
      'sort=modified',
      [
        'b-dir',
        'A.dir',
        'Beta.md',
        'notes.markdown',
        'zeta.md',
        'gamma',
        'alpha.TXT',
      ],
    ],
    [
      'sort=type',
      [
        'A.dir',
        'b-dir',
        'gamma',
        'notes.markdown',
        'Beta.md',
        'zeta.md',
        'alpha.TXT',
      ],
    ],
  ])('%s, folders first', async (query, expected) => {
    const { body } = await list(query);
    expect(names(body)).toEqual(expected);
    expect(body.total).toBe(7);
    expect(body.nextCursor).toBeUndefined();
  });

  it('adds the full modification time to each entry', async () => {
    const { body } = await list('sort=name');
    const beta = body.entries.find((e) => e.name === 'Beta.md');
    expect(beta?.modifiedAt).toBe(day(1).toISOString());
    expect(body.extensions).toEqual(['.markdown', '.md', '.txt']);
  });
});

describe('browse filters', () => {
  it.each([
    ['name=ET', ['Beta.md', 'zeta.md']],
    ['name=txt', ['alpha.TXT']],
    ['type=md', ['Beta.md', 'zeta.md']],
    ['type=.MD', ['Beta.md', 'zeta.md']],
    ['type=folders', ['A.dir', 'b-dir']],
    ['type=files', BY_NAME.slice(2)],
    [
      'type=files&name=a',
      ['alpha.TXT', 'Beta.md', 'gamma', 'notes.markdown', 'zeta.md'],
    ],
    ['type=pdf', []],
  ])('%s', async (query, expected) => {
    const { body } = await list(query);
    expect(names(body)).toEqual(expected);
    expect(body.total).toBe(expected.length);
    expect(body.extensions).toEqual(['.markdown', '.md', '.txt']);
  });
});

describe('browse batches', () => {
  it.each(['sort=name', 'sort=size&order=desc', 'sort=modified', 'sort=type'])(
    'limit=2 joins every row once, in order (%s)',
    async (query) => {
      const whole = names((await list(query)).body);
      expect(await allBatches(`${query}&limit=2`)).toEqual(whole);
      const first = await list(`${query}&limit=2`);
      expect(first.body.entries).toHaveLength(2);
      expect(first.body.total).toBe(7);
    },
  );

  it('neither skips nor repeats a row when the folder changes between batches', async () => {
    const first = await list('limit=3');
    expect(names(first.body)).toEqual(['A.dir', 'b-dir', 'alpha.TXT']);
    fs.writeFileSync(path.join(dir, 'aaa.md'), 'new before the cursor');
    fs.writeFileSync(path.join(dir, 'zzz.md'), 'new after the cursor');
    fs.renameSync(path.join(dir, 'gamma'), path.join(tmpRoot, 'gamma'));
    try {
      const rest: string[] = [];
      let cursor = first.body.nextCursor;
      while (cursor) {
        const { body } = await list(`limit=3&cursor=${cursor}`);
        rest.push(...names(body));
        cursor = body.nextCursor;
      }
      expect(rest).toEqual(['Beta.md', 'notes.markdown', 'zeta.md', 'zzz.md']);
    } finally {
      fs.rmSync(path.join(dir, 'aaa.md'));
      fs.rmSync(path.join(dir, 'zzz.md'));
      fs.renameSync(path.join(tmpRoot, 'gamma'), path.join(dir, 'gamma'));
    }
  });

  it('counts a folder’s children', async () => {
    const { body } = await list('type=folders');
    expect(body.entries.map((e) => e.itemCount)).toEqual([0, 2]);
  });
});

describe('browse refuses bad listing parameters', () => {
  it.each([
    ['a cursor that does not parse', 'cursor=not-a-cursor'],
    [
      'a cursor of JSON with the wrong shape',
      `cursor=${Buffer.from('{"x":1}').toString('base64url')}`,
    ],
  ])('400 SERVER_INVALID_REQUEST for %s', async (_label, query) => {
    const { status, body } = await list(query);
    expect([status, body.code]).toEqual([400, 'SERVER_INVALID_REQUEST']);
  });

  it.each([
    ['limit=0', 'limit=0'],
    ['limit above 500', 'limit=501'],
    ['a non-integer limit', 'limit=2.5'],
    ['an unknown sort', 'sort=colour'],
    ['an unknown order', 'order=up'],
  ])('400 (query validation) for %s', async (_label, query) => {
    const { status, body } = await list(query);
    expect([status, body.code]).toEqual([400, 'FST_ERR_VALIDATION']);
  });

  it.each([
    ['another sort', 'sort=size'],
    ['another order', 'order=desc'],
    ['another name filter', 'name=a'],
    ['another type filter', 'type=md'],
  ])('400 for a cursor made under %s', async (_label, query) => {
    const { body } = await list('limit=2');
    const res = await list(`${query}&limit=2&cursor=${body.nextCursor ?? ''}`);
    expect([res.status, res.body.code]).toEqual([
      400,
      'SERVER_INVALID_REQUEST',
    ]);
  });

  it('400 for a cursor made for another folder', async () => {
    const { body } = await list('limit=1');
    const res = await app.inject({
      method: 'GET',
      url: `/api/path/r/b-dir?k=${key}&limit=1&cursor=${body.nextCursor ?? ''}`,
    });
    expect([res.statusCode, res.json<Listing>().code]).toEqual([
      400,
      'SERVER_INVALID_REQUEST',
    ]);
  });

  it('accepts a cursor under the same view however the type filter is spelt', async () => {
    const { body } = await list('type=md&limit=1');
    const res = await list(`type=.MD&limit=1&cursor=${body.nextCursor ?? ''}`);
    expect(names(res.body)).toEqual(['zeta.md']);
  });
});
