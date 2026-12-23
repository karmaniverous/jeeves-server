/**
 * What the file and folder operations refuse beyond the basics (review 1 of #336): a path not spelt plainly (a `.` or empty segment), a tree holding a root or bringing the server's own files along, a moved link that would lead out of scope from its new place, a file link the server can't recreate, and `directoryCreate`'s names; and copies and moves waiting for an edit at their destination.
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

import type { FastifyInstance, FastifyRequest } from 'fastify';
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
const { withFileLock } = await import('../../util/lockManager.js');
const { requirePlainPath } = await import('./contentRoute.js');
const { pathMoveRenameHandlers } = await import('./pathMoveRename.js');
const { fileCreateHandlers } = await import('./fileCreate.js');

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
const codeOf = (res: { status: number; body: Record<string, unknown> }) => [
  res.status,
  res.body.code,
];

describe('paths not spelt plainly', () => {
  it.each([
    ['j/a/./b', 'linux'],
    ['j/a//b', 'linux'],
    ['j/a/b\\c', 'win32'],
  ] as const)('refuses %j on %s (400)', (spelled, platform) => {
    expect(() => {
      requirePlainPath(spelled, platform);
    }).toThrow('Invalid path');
  });

  it('refuses more than one leading slash (#351 finding 22)', () => {
    expect(() => {
      requirePlainPath('//j/a', 'linux');
    }).toThrow('Invalid path');
  });

  it.each(['/j/a/b/', 'j/a.b/c', 'j/a\\b'])('passes %j on Linux', (spelled) => {
    expect(() => {
      requirePlainPath(spelled, 'linux');
    }).not.toThrow();
  });

  it.each([`/./`, `//`])(
    'copy refuses a destination with %j in it (400)',
    async (odd) => {
      const res = await h.post(app, 'copy', 'r/a.md', {
        destination: url('dest').replace(/\/([^/]+)$/, `${odd}$1`),
      });
      expect(codeOf(res)).toEqual([400, 'SERVER_INVALID_PATH']);
    },
  );
});

describe('route paths not spelt plainly', () => {
  // Fastify passes `*` as a raw request spells it; light-my-request would
  // normalise these spellings away, so the handlers are called directly.
  const odd = [
    (rel: string) => rel.replace('/', '/./'),
    (rel: string) => rel.replace('/', '//'),
    ...(process.platform === 'win32'
      ? [(rel: string) => rel.replace(/\/([^/]*)$/, '\\$1')]
      : []),
  ];
  const request = {
    accessMode: 'insider',
    scopes: [],
    access: { entry: 'pathRename', class: 'content+insider' },
  } as unknown as FastifyRequest;

  it.each(odd)(
    'rename refuses spelling #%# (400) and renames nothing',
    async (spell) => {
      await expect(
        pathMoveRenameHandlers.pathRename(
          {
            params: { '*': spell(h.browse('r/a.md')) },
            query: {},
            body: { name: 'n.md', userConfirmed: true },
          },
          request,
        ),
      ).rejects.toMatchObject({ code: 'SERVER_INVALID_PATH' });
      expect(h.exists('r/a.md')).toBe(true);
    },
  );

  it.each(odd)('fileCreate refuses spelling #%# (400)', async (spell) => {
    await expect(
      fileCreateHandlers.fileCreate(
        {
          params: { '*': spell(h.browse('r/n.md')) },
          query: {},
          body: {},
        },
        request,
      ),
    ).rejects.toMatchObject({ code: 'SERVER_INVALID_PATH' });
    expect(h.exists('r/n.md')).toBe(false);
  });
});

describe('trees that hold or bring the server’s own files', () => {
  it('refuses a copy whose target would hold the export cache (403)', async () => {
    h.harnessMocks.config.exportCachePath = path.join(
      h.content,
      'dest',
      'cache',
      'export',
    );
    h.writeFiles({ 'x/export/planted.pdf': 'p' });
    const res = await h.post(app, 'copy', 'x', {
      destination: url('dest'),
      name: 'cache',
    });
    expect(codeOf(res)).toEqual([403, 'SERVER_FORBIDDEN']);
    expect(h.exists('dest/cache')).toBe(false);
  });
});

describe('links a move keeps as written', () => {
  // Relative symbolic links need privilege on Windows (junctions are
  // always absolute), so this runs where links are plain symlinks.
  it.skipIf(process.platform === 'win32')(
    'refuses a move whose relative link would lead out of scope from its new place',
    async () => {
      h.writeFiles({ 'd1/x/ok.md': 'ok', 'd1/d2/a/f.md': 'f', 'x/no.md': 'n' });
      fs.symlinkSync('../../x', path.join(h.content, 'd1', 'd2', 'a', 'l'));
      const scoped = await h.operationsApp({
        scopes: {
          allow: [`${url('d1')}/**`],
          deny: [],
          explicitAllow: [],
          explicitDeny: [],
        },
      });
      const res = await h.post(scoped, 'move', 'd1/d2/a', {
        destination: url('d1'),
        name: 'b',
        userConfirmed: true,
      });
      expect([res.status, res.body.message]).toEqual([
        403,
        `Path is outside your access scope (link ${url('d1/d2/a/l')})`,
      ]);
      expect(h.exists('d1/d2/a/l')).toBe(true);
      await scoped.close();
    },
  );
});

describe('file links the server cannot recreate', () => {
  it('answers 501 SERVER_NOT_CONFIGURED and leaves nothing', async () => {
    h.linkFolder(path.join(h.content, 'r', 'sub'), 'r/link');
    vi.spyOn(fsp, 'symlink').mockRejectedValue(
      Object.assign(new Error('privilege'), { code: 'EPERM' }),
    );
    const res = await h.post(app, 'copy', 'r', { destination: url('dest') });
    expect(codeOf(res)).toEqual([501, 'SERVER_NOT_CONFIGURED']);
    expect(fs.readdirSync(path.join(h.content, 'dest'))).toEqual(['x.md']);
  });
});

describe('directoryCreate names', () => {
  it.each(['CON', 'trailing.'])('refuses %j (400)', async (name) => {
    const res = await h.post(app, 'create-directory', `dest/${name}`);
    expect(codeOf(res)).toEqual([400, 'SERVER_INVALID_PATH']);
  });
});

describe('locks at the destination', () => {
  it.each(['copy', 'move'])(
    '%s waits for an edit held at its target',
    async (route) => {
      let release: () => void = () => undefined;
      const held = withFileLock(
        path.join(h.content, 'dest', 'a.md'),
        () =>
          new Promise<void>((resolve) => {
            release = resolve;
          }),
      );
      let done = false;
      const running = h
        .post(app, route, 'r/a.md', {
          destination: url('dest'),
          userConfirmed: true,
        })
        .then((res) => {
          done = true;
          return res;
        });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect([done, h.exists('dest/a.md')]).toEqual([false, false]);
      release();
      await held;
      expect((await running).status).toBe(200);
    },
  );
});
