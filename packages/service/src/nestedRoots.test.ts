/**
 * Roots that lie inside each other, over the real routes: who is shown which root, and that a file's access is the same at each of its addresses.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { getConfig, initConfig } from './config/index.js';
import { startWireApp, type WireApp } from './test/wire/wireApp.js';
import { WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';

/** The people, by what their entry in the config says. */
const PEOPLE = {
  admin: {},
  reader: { allow: ['/content/**'] },
  developer: { allow: ['/content/**', '/dev/**', '/scripts/**'] },
  /** Scoped by the address under the outer root. */
  outerReader: { allow: ['/jeeves/content/**'] },
  /** Two roots, but one folder in them, denied by the other address. */
  deniedReader: {
    scopes: {
      allow: ['/content/**', '/scripts/**'],
      deny: ['/jeeves/content/private/**'],
    },
  },
  /** May read a folder that is denied from writing by its other address. */
  keptReader: {
    allow: ['/content/**', '/scripts/**'],
    deny: [{ path: '/jeeves/content/private/**', level: 'write' }],
  },
} as const;
type Person = keyof typeof PEOPLE;

let wire: WireApp;
let configPath: string;
let original: Record<string, unknown>;

/** Load a config with the roots in an order. */
function loadRoots(ids: readonly string[]): void {
  const folder = (id: string) =>
    id === 'openclaw' || id === 'jeeves'
      ? path.join(wire.contentDir, id)
      : path.join(wire.contentDir, 'jeeves', id);
  fs.writeFileSync(
    configPath,
    JSON.stringify({
      ...original,
      insiders: Object.fromEntries(
        Object.entries(PEOPLE).map(([name, entry]) => [
          `${name}@wire.test`,
          { ...entry, seed: `nested-seed-${name}` },
        ]),
      ),
      outsiderPolicy: { deny: ['/content/private/**'] },
      roots: Object.fromEntries(ids.map((id) => [id, folder(id)])),
    }),
  );
  initConfig(configPath);
}

const OUTER_FIRST = ['openclaw', 'jeeves', 'content', 'dev', 'scripts'];
const OUTER_LAST = [...OUTER_FIRST].reverse();

beforeAll(async () => {
  wire = await startWireApp();
  configPath = getConfig().configPath;
  original = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<
    string,
    unknown
  >;
  const files = {
    'openclaw/agent.md': '# Agent',
    'jeeves/config/secret.json': '{}',
    'jeeves/content/a.md': '# A',
    'jeeves/content/private/p.md': '# P',
    'jeeves/dev/d.md': '# D',
    'jeeves/scripts/s.md': '# S',
  };
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(wire.contentDir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  if (process.platform === 'win32') return;
  const links = {
    'jeeves/dev/link.md': 'jeeves/content/a.md',
    'jeeves/scripts/link.md': 'jeeves/content/private/p.md',
    'jeeves/scripts/docs': 'jeeves/content',
  };
  for (const [link, target] of Object.entries(links))
    fs.symlinkSync(
      path.join(wire.contentDir, target),
      path.join(wire.contentDir, link),
    );
});

afterAll(async () => {
  await wire.close();
});

const as = (person: Person) => ({
  cookie: `jeeves_session=${createSessionCookie(`${person}@wire.test`, WIRE_SESSION_SECRET)}`,
});

const get = (person: Person, url: string) =>
  wire.app.inject({ method: 'GET', url, headers: as(person) });

/** The roots a person is shown. */
const rootsOf = async (person: Person) =>
  (await get(person, '/api/drives'))
    .json<{ letter: string }[]>()
    .map((r) => r.letter);

/** A folder's entries, each folder with how many a person finds in it. */
const listing = async (person: Person, url: string) =>
  Object.fromEntries(
    (await get(person, `/api/path${url}`))
      .json<{ entries: { name: string; itemCount: number | null }[] }>()
      .entries.map((e) => [e.name, e.itemCount]),
  );

const crumbsOf = async (person: Person, url: string) =>
  (await get(person, url))
    .json<{ breadcrumbs: { path: string }[] }>()
    .breadcrumbs.map((b) => b.path);

// On Windows the roots are the drives, which hold no other root.
describe.skipIf(process.platform === 'win32').each([
  ['the outer root first', OUTER_FIRST],
  ['the outer root last', OUTER_LAST],
])('roots inside a root, with %s', (_order, ids) => {
  beforeAll(() => {
    loadRoots(ids);
  });

  it(
    'shows each person their roots',
    {
      meta: {
        harm: 'access',
        catches:
          'Someone who may see the content alone is shown the folder of the whole installation.',
      },
    },
    async () => {
      const inOrder = (roots: string[]) => ids.filter((r) => roots.includes(r));
      expect(await rootsOf('admin')).toEqual(inOrder(['openclaw', 'jeeves']));
      expect(await rootsOf('reader')).toEqual(['content']);
      expect(await rootsOf('developer')).toEqual(
        inOrder(['content', 'dev', 'scripts']),
      );
      expect(await rootsOf('outerReader')).toEqual(['jeeves']);
    },
  );

  it(
    'lists and counts what a person may read, by either address',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A root inside another one looks empty to someone who may read all of it.',
      },
    },
    async () => {
      const all = { 'a.md': null, private: 1 };
      expect(await listing('reader', '/content')).toEqual(all);
      expect(await listing('reader', '/jeeves/content')).toEqual(all);
      expect(await listing('outerReader', '/jeeves/content')).toEqual(all);
      expect(await listing('outerReader', '/jeeves')).toEqual({ content: 2 });
    },
  );

  it(
    'opens nothing beyond the scopes at any address',
    {
      meta: {
        harm: 'access',
        catches:
          'Someone with one inner root reaches the outer root or another inner one.',
      },
    },
    async () => {
      const refused = [
        '/api/path/jeeves',
        '/api/raw/jeeves/config/secret.json',
        '/api/raw/dev/d.md',
        '/api/raw/jeeves/dev/d.md',
        '/api/raw/openclaw/agent.md',
        // A link to a file they may read, from a folder they may not.
        '/api/raw/dev/link.md',
        '/api/raw/jeeves/dev/link.md',
      ];
      for (const url of refused)
        expect([url, (await get('reader', url)).statusCode]).toEqual([
          url,
          403,
        ]);
    },
  );

  it(
    'refuses a denied folder at its other address too',
    {
      meta: {
        harm: 'access',
        catches:
          'A folder denied by one address opens, is counted or is archived by another.',
      },
    },
    async () => {
      const person = 'deniedReader';
      for (const at of ['/content', '/jeeves/content', '/scripts/docs']) {
        expect(
          (await get(person, `/api/raw${at}/private/p.md`)).statusCode,
        ).toBe(403);
        expect(await listing(person, at)).toEqual({ 'a.md': null });
        const tar = await get(person, `/api/export${at}?format=tar`);
        expect(tar.statusCode).toBe(200);
        expect(tar.body).toContain('a.md');
        expect(tar.body).not.toContain('p.md');
      }
    },
  );

  it(
    'keeps a folder from being changed at each of its addresses',
    {
      meta: {
        harm: 'access',
        catches:
          'A file that someone may only read is written through a link, or at its address under another root.',
      },
    },
    async () => {
      const write = async (at: string) => {
        const res = await wire.app.inject({
          method: 'PUT',
          url: `/api/file${at}`,
          headers: as('keptReader'),
          payload: { content: '# P' },
        });
        return res.statusCode;
      };
      for (const at of [
        '/content/private/p.md',
        '/jeeves/content/private/p.md',
        '/scripts/docs/private/p.md',
        '/scripts/link.md',
      ]) {
        const read = await get('keptReader', `/api/raw${at}`);
        expect([at, read.statusCode, await write(at)]).toEqual([at, 200, 403]);
      }
      expect(await write('/content/a.md')).toBe(200);
    },
  );

  it(
    'opens a link from someone with other roots, with breadcrumbs that open',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          "A link that an administrator sends opens nothing for its reader, or its breadcrumbs lead where they can't go.",
      },
    },
    async () => {
      const url = '/api/file/jeeves/content/a.md';
      expect(await crumbsOf('reader', url)).toEqual([
        'content',
        'content/a.md',
      ]);
      expect(await crumbsOf('admin', '/api/file/content/a.md')).toEqual([
        'jeeves',
        'jeeves/content',
        'jeeves/content/a.md',
      ]);
      const fsPath = path.join(wire.contentDir, 'jeeves/content/a.md');
      const found = await get(
        'reader',
        `/api/resolve-path?fsPath=${encodeURIComponent(fsPath)}`,
      );
      expect(found.json<{ browsePath: string }>().browsePath).toBe(
        'content/a.md',
      );
    },
  );

  it(
    'opens a share made at either address, and shares only what the sharer may',
    {
      meta: {
        harm: 'access',
        catches:
          'A share opens a file that is denied by another address, to its maker or to outsiders.',
      },
    },
    async () => {
      const share = async (person: Person, target: string) =>
        wire.app.inject({
          method: 'POST',
          url: '/api/share',
          headers: as(person),
          payload: { path: target },
        });
      const open = async (folder: string, file: string) => {
        const made = await share('deniedReader', folder);
        const query = made.json<{ url: string }>().url.split('?')[1];
        const url = `/api/raw${folder}/${file}?${query}`;
        return (await wire.app.inject({ url })).statusCode;
      };
      expect(await open('/jeeves/content', 'a.md')).toBe(200);
      expect(await open('/content', 'private/p.md')).toBe(401);
      expect(await open('/scripts', 's.md')).toBe(200);
      expect(await open('/scripts', 'link.md')).toBe(401);
      expect((await share('deniedReader', '/content/private')).statusCode).toBe(
        403,
      );
      const outside = await wire.app.inject({
        method: 'POST',
        url: '/api/util/share-for',
        headers: as('admin'),
        payload: {
          path: '/jeeves/content/private/p.md',
          insiders: ['someone@outside.test'],
        },
      });
      expect(outside.json<{ type: string }>().type).toBe('policy-denied');
    },
  );
});
