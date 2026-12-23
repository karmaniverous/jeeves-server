/**
 * `pathDelete` (Decisions 44, 55): refused without `userConfirmed` (428, nothing removed, the message says what would go); `dryRun` answers the preview and wins over `userConfirmed`; a confirmed delete removes the tree depth-first, links but never their targets; a delete that stops part-way answers 500 `SERVER_INCOMPLETE` listing what is left; refused paths, scopes and the lock taken over the whole tree.
 */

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
const { withFileLock } = await import('../../util/lockManager.js');

let app: FastifyInstance;

beforeEach(async () => {
  h.freshContent();
  h.writeFiles({ 'r/a.md': 'aaa', 'r/sub/b.md': 'bb', 'keep.md': 'k' });
  app = await h.operationsApp();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
  h.removeContent();
});

const url = (rel: string) => `/${h.browse(rel)}`;

describe('pathDelete confirmation', () => {
  it('refuses without userConfirmed (428), removes nothing and says what would go', async () => {
    const res = await h.post(app, 'delete', 'r');
    expect([res.status, res.body.code]).toEqual([
      428,
      'SERVER_CONFIRMATION_REQUIRED',
    ]);
    expect(res.body.message).toBe(
      `Nothing was deleted. Would delete ${url('r')} (4 entries, 5 B). It may not be recoverable. Share links to ${url('r')} would stop working. Ask the user, then call again with userConfirmed: true.`,
    );
    expect(h.exists('r/sub/b.md')).toBe(true);
    expect(h.harnessMocks.events).toEqual([]);
  });

  it('refuses userConfirmed: false too', async () => {
    const res = await h.post(app, 'delete', 'r', { userConfirmed: false });
    expect(res.status).toBe(428);
  });

  it.each([{ dryRun: true }, { dryRun: true, userConfirmed: true }])(
    'answers the preview for %j and removes nothing',
    async (body) => {
      const res = await h.post(app, 'delete', 'r', body);
      expect(res).toEqual({
        status: 200,
        body: {
          dryRun: true,
          paths: [url('r')],
          entries: 4,
          bytes: 5,
          crossDrive: false,
        },
      });
      expect(h.exists('r')).toBe(true);
    },
  );
});

describe('pathDelete', () => {
  it('removes a folder and everything in it, and logs it', async () => {
    const res = await h.post(app, 'delete', 'r', { userConfirmed: true });
    expect(res).toEqual({
      status: 200,
      body: { deleted: 4, paths: [url('r')] },
    });
    expect(h.exists('r')).toBe(false);
    expect(h.exists('keep.md')).toBe(true);
    expect(h.harnessMocks.events).toEqual([
      {
        kind: 'path_deleted',
        actor: 'ins@x.test',
        paths: [url('r')],
        entries: 4,
        userConfirmed: true,
      },
    ]);
    // The folder, and every folder of the tree that went.
    expect(h.harnessMocks.invalidated).toEqual([
      path.join(h.content, 'r'),
      path.join(h.content, 'r'),
      path.join(h.content, 'r', 'sub'),
    ]);
  });

  it('removes a file', async () => {
    const res = await h.post(app, 'delete', 'keep.md', { userConfirmed: true });
    expect(res.body).toEqual({ deleted: 1, paths: [url('keep.md')] });
    expect(h.exists('keep.md')).toBe(false);
  });

  it('removes a link inside the tree, never its target', async () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-target-'));
    fs.writeFileSync(path.join(outside, 'precious.md'), 'p');
    h.linkFolder(outside, 'r/link');
    const res = await h.post(app, 'delete', 'r', { userConfirmed: true });
    expect(res.status).toBe(200);
    expect(fs.readFileSync(path.join(outside, 'precious.md'), 'utf8')).toBe(
      'p',
    );
    fs.rmSync(outside, { recursive: true, force: true });
  });

  it('answers 404 for a path with nothing there', async () => {
    const res = await h.post(app, 'delete', 'nothing', { userConfirmed: true });
    expect([res.status, res.body.code]).toEqual([404, 'SERVER_NOT_FOUND']);
  });

  it('answers 500 SERVER_INCOMPLETE listing what is left when it stops part-way', async () => {
    const rmdir = fsp.rmdir.bind(fsp);
    vi.spyOn(fsp, 'rmdir').mockImplementation(async (p: fs.PathLike) => {
      if (String(p).endsWith('sub')) throw new Error('busy');
      return rmdir(p);
    });
    const res = await h.post(app, 'delete', 'r', { userConfirmed: true });
    const left = [url('r'), url('r/a.md'), url('r/sub')];
    expect([res.status, res.body.code]).toEqual([500, 'SERVER_INCOMPLETE']);
    expect(res.body.message).toBe(
      `Deleted 1 of 4 entries of ${url('r')}: ${url('r/sub/b.md')}. 3 entries are left: ${left.join(', ')}.`,
    );
    expect(h.exists('r/a.md')).toBe(true);
    expect(h.exists('r/sub/b.md')).toBe(false);
    expect(h.harnessMocks.events).toEqual([
      expect.objectContaining({ kind: 'path_deleted', entries: 1, left }),
    ]);
  });
});

describe('pathDelete refusals', () => {
  it('refuses a .git folder (403) and removes nothing', async () => {
    h.writeFiles({ 'repo/.git/HEAD': 'ref' });
    const res = await h.post(app, 'delete', 'repo/.git', {
      userConfirmed: true,
    });
    expect([res.status, res.body.code]).toEqual([403, 'SERVER_FORBIDDEN']);
    expect(h.exists('repo/.git/HEAD')).toBe(true);
  });

  it('refuses a folder holding the server’s config file (403)', async () => {
    h.writeFiles({ 'srv/config.json': '{}' });
    h.harnessMocks.config.configPath = path.join(h.content, 'srv/config.json');
    const res = await h.post(app, 'delete', 'srv', { userConfirmed: true });
    expect([res.status, res.body.code]).toEqual([403, 'SERVER_FORBIDDEN']);
    expect(h.exists('srv/config.json')).toBe(true);
  });

  it('refuses a tree with an entry outside the caller’s scopes, naming it', async () => {
    const scoped = await h.operationsApp({
      scopes: {
        allow: [`${url('r')}/**`],
        deny: [`${url('r/sub')}/**`],
        explicitAllow: [],
        explicitDeny: [],
      },
    });
    const res = await h.post(scoped, 'delete', 'r', { userConfirmed: true });
    expect([res.status, res.body.code]).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
    expect(res.body.message).toBe(
      `Path is outside your access scope (${url('r/sub')})`,
    );
    expect(h.exists('r/a.md')).toBe(true);
    await scoped.close();
  });
});

describe('pathDelete locks', () => {
  it('waits for an edit beneath the folder, then deletes', async () => {
    let release: () => void = () => undefined;
    const held = withFileLock(
      path.join(h.content, 'r', 'sub', 'b.md'),
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    let done = false;
    const deleting = h
      .post(app, 'delete', 'r', { userConfirmed: true })
      .then((res) => {
        done = true;
        return res;
      });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect([done, h.exists('r/sub/b.md')]).toEqual([false, true]);
    release();
    await held;
    expect((await deleting).status).toBe(200);
    expect(h.exists('r')).toBe(false);
  });
});
