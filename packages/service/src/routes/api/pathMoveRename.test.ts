import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../config/index.js', async () => {
  const { harnessMocks } = await import('./pathOperations.mockState.js');
  return { getConfig: () => harnessMocks.config };
});
vi.mock('../../services/eventQueue.js', async () => {
  const { harnessMocks } = await import('./pathOperations.mockState.js');
  return { appendEvent: (e: unknown) => harnessMocks.events.push(e) };
});
vi.mock('../../services/listingDetails.js', async () => {
  const { harnessMocks } = await import('./pathOperations.mockState.js');
  return {
    invalidateListing: (p: string) => harnessMocks.invalidated.push(p),
  };
});

const h = await import('./pathOperations.testHelpers.js');

let app: FastifyInstance;

beforeEach(async () => {
  h.freshContent();
  h.writeFiles({ 'r/a.md': 'aaa', 'r/sub/b.md': 'bb', 'dest/x.md': 'x' });
  app = await h.operationsApp();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
  h.removeContent();
});

const url = (rel: string) => `/${h.browse(rel)}`;
const move = (rel: string, body: object) =>
  h.post(app, 'move', rel, { destination: url('dest'), ...body });

/** Make `rename` of the source fail as across drives (EXDEV). */
function crossDriveRename(): void {
  const rename = fsp.rename.bind(fsp);
  vi.spyOn(fsp, 'rename').mockImplementation(async (from, to) => {
    if (String(from) === path.join(h.content, 'r'))
      throw Object.assign(new Error('cross-device'), { code: 'EXDEV' });
    return rename(from, to);
  });
}

describe('pathMove', () => {
  it(
    'refuses without userConfirmed (428) and moves nothing',
    {
      meta: {
        harm: 'data-loss',
        catches: 'A file is moved without the question that comes first.',
      },
    },
    async () => {
      const res = await move('r', {});
      expect([res.status, res.body.code]).toEqual([
        428,
        'SERVER_CONFIRMATION_REQUIRED',
      ]);
      expect(res.body.message).toBe(
        `Nothing was moved. Would move ${url('r')} to ${url('dest/r')} (4 entries, 5 B). Share links to ${url('r')} would stop working. Ask the user, then call again with userConfirmed: true.`,
      );
      expect([h.exists('r'), h.exists('dest/r')]).toEqual([true, false]);
    },
  );

  it(
    'never overwrites (409)',
    {
      meta: {
        harm: 'data-loss',
        catches: 'A move overwrites a file or folder of the same name.',
      },
    },
    async () => {
      const res = await move('r/a.md', { name: 'x.md', userConfirmed: true });
      expect([res.status, res.body.code]).toEqual([409, 'SERVER_CONFLICT']);
      expect(fs.readFileSync(path.join(h.content, 'dest/x.md'), 'utf8')).toBe(
        'x',
      );
    },
  );

  it(
    'refuses a tree with a link outside the caller’s scopes, naming it',
    {
      meta: {
        harm: 'access',
        catches:
          'A moved folder takes along files that the person may not see.',
      },
    },
    async () => {
      h.writeFiles({ 'secret/s.md': 's' });
      h.linkFolder(path.join(h.content, 'secret'), 'r/link');
      const scoped = await h.operationsApp({
        scopes: {
          allow: [`${url('r')}/**`, `${url('dest')}/**`],
          deny: [],
          explicitAllow: [],
          explicitDeny: [],
        },
      });
      const res = await h.post(scoped, 'move', 'r', {
        destination: url('dest'),
        userConfirmed: true,
      });
      expect([res.status, res.body.message]).toEqual([
        403,
        `Path is outside your access scope (link ${url('r/link')})`,
      ]);
      expect(h.exists('r/a.md')).toBe(true);
      await scoped.close();
    },
  );
});

describe('pathMove across drives', () => {
  it(
    'copies, then deletes the source',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A move to another drive deletes the source before the copy is complete, or leaves the copy out.',
      },
    },
    async () => {
      crossDriveRename();
      const res = await move('r', { userConfirmed: true });
      expect(res.body).toEqual({ moved: 4, from: url('r'), to: url('dest/r') });
      expect([h.exists('r'), h.exists('dest/r/sub/b.md')]).toEqual([
        false,
        true,
      ]);
    },
  );

  it(
    'answers SERVER_INCOMPLETE with the destination complete when the source can’t all go',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A move that left files behind is reported as done.',
      },
    },
    async () => {
      crossDriveRename();
      const unlink = fsp.unlink.bind(fsp);
      vi.spyOn(fsp, 'unlink').mockImplementation(async (p) => {
        if (String(p) === path.join(h.content, 'r', 'a.md'))
          throw new Error('locked');
        return unlink(p);
      });
      const res = await move('r', { userConfirmed: true });
      expect([res.status, res.body.code]).toEqual([500, 'SERVER_INCOMPLETE']);
      expect(res.body.message).toBe(
        `Copied ${url('r')} to ${url('dest/r')}: the destination is complete, but the source could not all be removed. 2 entries are left: ${url('r')}, ${url('r/a.md')}.`,
      );
      expect(h.exists('dest/r/a.md')).toBe(true);
      expect(h.harnessMocks.events).toEqual([
        expect.objectContaining({
          kind: 'path_moved',
          left: [url('r'), url('r/a.md')],
        }),
      ]);
    },
  );
});

describe('pathRename', () => {
  const rename = (rel: string, body: object) =>
    h.post(app, 'rename', rel, body);

  it(
    'never overwrites (409)',
    {
      meta: {
        harm: 'data-loss',
        catches: 'A rename overwrites a file of the same name.',
      },
    },
    async () => {
      const res = await rename('r/a.md', { name: 'sub', userConfirmed: true });
      expect([res.status, res.body.code]).toEqual([409, 'SERVER_CONFLICT']);
    },
  );

  it(
    'refuses a name held by a hard link to the same file (409), changing nothing',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A rename onto a second name of the same file deletes one of the two.',
      },
    },
    async () => {
      fs.linkSync(
        path.join(h.content, 'r/a.md'),
        path.join(h.content, 'r/b.md'),
      );
      const res = await rename('r/a.md', { name: 'b.md', userConfirmed: true });
      expect([res.status, res.body.code]).toEqual([409, 'SERVER_CONFLICT']);
      expect(fs.readdirSync(path.join(h.content, 'r'))).toEqual([
        'a.md',
        'b.md',
        'sub',
      ]);
    },
  );
});
