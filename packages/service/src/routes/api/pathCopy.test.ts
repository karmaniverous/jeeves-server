import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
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
const copy = (rel: string, body: object, to = app) =>
  h.post(to, 'copy', rel, { destination: url('dest'), ...body });
const text = (rel: string) =>
  fs.readFileSync(path.join(h.content, rel), 'utf8');
const temps = () =>
  fs
    .readdirSync(path.join(h.content, 'dest'))
    .filter((n) => n.includes('jeeves-tmp'));

describe('pathCopy', () => {
  it(
    'never overwrites (409)',
    {
      meta: {
        harm: 'data-loss',
        catches: 'A copy overwrites a file or folder of the same name.',
      },
    },
    async () => {
      const res = await copy('r/a.md', { name: 'x.md' });
      expect([res.status, res.body.code]).toEqual([409, 'SERVER_CONFLICT']);
      expect(text('dest/x.md')).toBe('x');
    },
  );

  it(
    'refuses a folder below itself (400)',
    {
      meta: {
        harm: 'outage',
        catches: 'A folder copied into itself fills the disk.',
      },
    },
    async () => {
      const res = await h.post(app, 'copy', 'r', {
        destination: url('r/sub'),
        name: 'r2',
      });
      expect([res.status, res.body.code]).toEqual([400, 'SERVER_INVALID_PATH']);
    },
  );

  it(
    'refuses a new name that leads out of the folder (400)',
    {
      meta: {
        harm: 'access',
        catches:
          'A name with ".." in it writes a file outside the folders that the server offers.',
      },
    },
    async () => {
      const res = await copy('r/a.md', { name: '../out.md' });
      expect([res.status, res.body.code]).toEqual([400, 'SERVER_INVALID_PATH']);
      expect(h.exists('out.md')).toBe(false);
    },
  );
});

describe('pathCopy mechanics', () => {
  it(
    'removes the temporary copy and leaves nothing when copying fails',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A copy that failed half way stands there as if it were complete.',
      },
    },
    async () => {
      const copyFile = fsp.copyFile.bind(fsp);
      let calls = 0;
      vi.spyOn(fsp, 'copyFile').mockImplementation(async (from, to, mode) => {
        if (++calls === 2) throw new Error('disk full');
        return copyFile(from, to, mode);
      });
      const res = await copy('r', {});
      expect(res.status).toBe(500);
      expect([h.exists('dest/r'), temps()]).toEqual([false, []]);
      expect(h.harnessMocks.events).toEqual([]);
    },
  );
});

describe('pathCopy scopes and links', () => {
  const scopes = (allow: string[]) => ({
    allow,
    deny: [],
    explicitAllow: [],
    explicitDeny: [],
  });

  it(
    'refuses a destination outside the caller’s scopes (403)',
    {
      meta: {
        harm: 'access',
        catches: "A copy can be placed outside the person's scopes.",
      },
    },
    async () => {
      const scoped = await h.operationsApp({
        scopes: scopes([`${url('r')}/**`]),
      });
      const res = await copy('r/a.md', {}, scoped);
      expect([res.status, res.body.code]).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
      await scoped.close();
    },
  );

  it(
    'refuses a tree with a link outside the caller’s scopes, naming it',
    {
      meta: {
        harm: 'access',
        catches:
          'A copied folder brings along a file that a link leads to and the person may not see.',
      },
    },
    async () => {
      h.writeFiles({ 'secret/s.md': 's' });
      h.linkFolder(path.join(h.content, 'secret'), 'r/link');
      const scoped = await h.operationsApp({
        scopes: scopes([`${url('r')}/**`, `${url('dest')}/**`]),
      });
      const res = await copy('r', {}, scoped);
      expect([res.status, res.body.code]).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
      expect(res.body.message).toBe(
        `Path is outside your access scope (link ${url('r/link')})`,
      );
      expect(h.exists('dest/r')).toBe(false);
      await scoped.close();
    },
  );

  // Only where roots are configured folders: on Windows every drive is a
  // root, so a link elsewhere on the disk still leads inside the roots.
  it.skipIf(process.platform === 'win32')(
    'refuses a tree with a link that leads outside the roots',
    {
      meta: {
        harm: 'access',
        catches:
          'A copied folder brings along a file from outside the folders that the server offers.',
      },
    },
    async () => {
      const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-out-'));
      h.linkFolder(outside, 'r/link');
      const res = await copy('r', {});
      expect([res.status, res.body.message]).toEqual([
        403,
        `Path is outside your access scope (link ${url('r/link')})`,
      ]);
      fs.rmSync(outside, { recursive: true, force: true });
    },
  );
});
