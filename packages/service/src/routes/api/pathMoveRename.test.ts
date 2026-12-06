/**
 * `pathMove` and `pathRename` (Decisions 44, 55): both refused without `userConfirmed` (428, nothing changed); `dryRun` previews (a move across drives says so); a confirmed move is one `rename`, or across drives a copy then a delete of the source that answers 500 `SERVER_INCOMPLETE` when the source can't all be removed (the destination complete); a rename never overwrites, refuses bad names, and changes only the letter case through a temporary name.
 */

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
  it('refuses without userConfirmed (428) and moves nothing', async () => {
    const res = await move('r', {});
    expect([res.status, res.body.code]).toEqual([
      428,
      'SERVER_CONFIRMATION_REQUIRED',
    ]);
    expect(res.body.message).toBe(
      `Nothing was moved. Would move ${url('r')} to ${url('dest/r')} (4 entries, 5 B). Share links to ${url('r')} would stop working. Ask the user, then call again with userConfirmed: true.`,
    );
    expect([h.exists('r'), h.exists('dest/r')]).toEqual([true, false]);
  });

  it('answers the preview for dryRun, even with userConfirmed', async () => {
    const res = await move('r', { dryRun: true, userConfirmed: true });
    expect(res.body).toEqual({
      dryRun: true,
      paths: [url('r'), url('dest/r')],
      entries: 4,
      bytes: 5,
      crossDrive: false,
    });
    expect(h.exists('r')).toBe(true);
  });

  it('moves with userConfirmed, under a new name, and logs it', async () => {
    const res = await move('r', { name: 'q', userConfirmed: true });
    expect(res.body).toEqual({ moved: 4, from: url('r'), to: url('dest/q') });
    expect([h.exists('r'), h.exists('dest/q/sub/b.md')]).toEqual([false, true]);
    expect(h.harnessMocks.events).toEqual([
      {
        kind: 'path_moved',
        actor: 'ins@x.test',
        paths: [url('r'), url('dest/q')],
        entries: 4,
        userConfirmed: true,
      },
    ]);
    expect(h.harnessMocks.invalidated).toEqual([
      path.join(h.content, 'r'),
      path.join(h.content, 'dest', 'q'),
      path.join(h.content, 'r'),
      path.join(h.content, 'r', 'sub'),
    ]);
  });

  it('never overwrites (409)', async () => {
    const res = await move('r/a.md', { name: 'x.md', userConfirmed: true });
    expect([res.status, res.body.code]).toEqual([409, 'SERVER_CONFLICT']);
    expect(fs.readFileSync(path.join(h.content, 'dest/x.md'), 'utf8')).toBe(
      'x',
    );
  });

  it('refuses a tree with a link outside the caller’s scopes, naming it', async () => {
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
  });

  it('refuses a move below itself (400)', async () => {
    const res = await h.post(app, 'move', 'r', {
      destination: url('r/sub'),
      userConfirmed: true,
    });
    expect([res.status, res.body.code]).toEqual([400, 'SERVER_INVALID_PATH']);
  });

  it('says in the preview when the destination is on another drive', async () => {
    const stat = fsp.stat.bind(fsp);
    vi.spyOn(fsp, 'stat').mockImplementation(async (p) => {
      const st = await stat(p);
      return String(p) === path.join(h.content, 'dest')
        ? Object.assign(st, { dev: st.dev + 1 })
        : st;
    });
    const res = await move('r', {});
    expect(res.body.message).toContain(
      'The move crosses drives: every byte is copied, then the source is deleted, which takes longer.',
    );
  });
});

describe('pathMove across drives', () => {
  it('copies, then deletes the source', async () => {
    crossDriveRename();
    const res = await move('r', { userConfirmed: true });
    expect(res.body).toEqual({ moved: 4, from: url('r'), to: url('dest/r') });
    expect([h.exists('r'), h.exists('dest/r/sub/b.md')]).toEqual([false, true]);
  });

  it('leaves temporary siblings out of the copy, and deletes them with the source (Decision 118)', async () => {
    h.writeFiles({
      'r/.a.md.jeeves-tmp-0a1b': 'draft',
      'r/.c.jeeves-tmp-ff00/in.md': 'i',
    });
    crossDriveRename();
    const res = await move('r', { userConfirmed: true });
    expect(res.status).toBe(200);
    expect(fs.readdirSync(path.join(h.content, 'dest', 'r')).sort()).toEqual([
      'a.md',
      'sub',
    ]);
    expect(h.exists('r')).toBe(false);
  });

  it('applies the copy cap (413) and leaves the source', async () => {
    crossDriveRename();
    h.harnessMocks.config.files.copyMaxMb = 4 / 1024 / 1024;
    const res = await move('r', { userConfirmed: true });
    expect([res.status, res.body.code]).toEqual([413, 'SERVER_TOO_LARGE']);
    expect([h.exists('r/a.md'), h.exists('dest/r')]).toEqual([true, false]);
  });

  it('answers SERVER_INCOMPLETE with the destination complete when the source can’t all go', async () => {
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
  });
});

describe('pathRename', () => {
  const rename = (rel: string, body: object) =>
    h.post(app, 'rename', rel, body);

  it('refuses without userConfirmed (428)', async () => {
    const res = await rename('r', { name: 'q' });
    expect(res.status).toBe(428);
    expect(res.body.message).toMatch(/^Nothing was renamed\. Would rename /);
    expect(h.exists('r')).toBe(true);
  });

  it('renames in the same folder', async () => {
    const res = await rename('r', { name: 'q', userConfirmed: true });
    expect(res.body).toEqual({ renamed: 4, from: url('r'), to: url('q') });
    expect([h.exists('r'), h.exists('q/a.md')]).toEqual([false, true]);
  });

  it('never overwrites (409)', async () => {
    const res = await rename('r/a.md', { name: 'sub', userConfirmed: true });
    expect([res.status, res.body.code]).toEqual([409, 'SERVER_CONFLICT']);
  });

  it.each(['../q', 'a/b', '..', 'LPT1'])(
    'refuses the name %j (400)',
    async (name) => {
      const res = await rename('r', { name, userConfirmed: true });
      expect([res.status, res.body.code]).toEqual([400, 'SERVER_INVALID_PATH']);
    },
  );

  it('answers the preview for dryRun and renames nothing', async () => {
    const res = await rename('r', { name: 'q', dryRun: true });
    expect(res.body).toEqual({
      dryRun: true,
      paths: [url('r'), url('q')],
      entries: 4,
      bytes: 5,
      crossDrive: false,
    });
    expect(h.exists('r')).toBe(true);
  });

  it('logs path_renamed and drops the listing caches', async () => {
    await rename('r', { name: 'q', userConfirmed: true });
    expect(h.harnessMocks.events).toEqual([
      {
        kind: 'path_renamed',
        actor: 'ins@x.test',
        paths: [url('r'), url('q')],
        entries: 4,
        userConfirmed: true,
      },
    ]);
    expect(h.harnessMocks.invalidated).toEqual([
      path.join(h.content, 'r'),
      path.join(h.content, 'q'),
      path.join(h.content, 'r'),
      path.join(h.content, 'r', 'sub'),
    ]);
  });

  it('refuses a name held by a hard link to the same file (409), changing nothing', async () => {
    fs.linkSync(path.join(h.content, 'r/a.md'), path.join(h.content, 'r/b.md'));
    const res = await rename('r/a.md', { name: 'b.md', userConfirmed: true });
    expect([res.status, res.body.code]).toEqual([409, 'SERVER_CONFLICT']);
    expect(fs.readdirSync(path.join(h.content, 'r'))).toEqual([
      'a.md',
      'b.md',
      'sub',
    ]);
  });

  it('renames back when the second step of a case change fails', async () => {
    const real = fsp.rename.bind(fsp);
    vi.spyOn(fsp, 'rename').mockImplementation(async (from, to) => {
      if (path.basename(String(to)) === 'A.md') throw new Error('busy');
      return real(from, to);
    });
    const res = await rename('r/a.md', { name: 'A.md', userConfirmed: true });
    expect(res.status).toBe(500);
    expect(fs.readdirSync(path.join(h.content, 'r'))).toEqual(['a.md', 'sub']);
  });

  it('changes only the letter case', async () => {
    const res = await rename('r/a.md', { name: 'A.md', userConfirmed: true });
    expect(res.status).toBe(200);
    expect(fs.readdirSync(path.join(h.content, 'r'))).toEqual(['A.md', 'sub']);
  });
});
