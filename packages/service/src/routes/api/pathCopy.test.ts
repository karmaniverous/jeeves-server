/**
 * `pathCopy` (Decisions 39, 55, 67): a file or folder copied into a destination folder through a hidden `.<name>.jeeves-tmp-<id>` sibling renamed into place, so the copy is never half visible and a failure leaves nothing; never over an existing path (409); `dryRun`; the `files.copyMaxMb` cap; never into itself; the destination's name and scopes; links inside the tree carried over only when they lead inside the caller's scopes, a link to a sibling following the copy.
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
  it('copies a folder, keeping its name, and leaves the source', async () => {
    const res = await copy('r', {});
    expect(res).toEqual({
      status: 200,
      body: { copied: 4, from: url('r'), to: url('dest/r') },
    });
    expect([text('dest/r/a.md'), text('dest/r/sub/b.md')]).toEqual([
      'aaa',
      'bb',
    ]);
    expect(text('r/a.md')).toBe('aaa');
    expect(temps()).toEqual([]);
    expect(h.harnessMocks.events).toEqual([
      {
        kind: 'path_copied',
        actor: 'ins@x.test',
        paths: [url('r'), url('dest/r')],
        entries: 4,
      },
    ]);
    expect(h.harnessMocks.invalidated).toEqual([
      path.join(h.content, 'dest', 'r'),
    ]);
  });

  it('copies a file under a new name, without confirmation', async () => {
    const res = await copy('r/a.md', { name: 'c.md' });
    expect(res.body).toEqual({
      copied: 1,
      from: url('r/a.md'),
      to: url('dest/c.md'),
    });
    expect(text('dest/c.md')).toBe('aaa');
  });

  it('answers the preview for dryRun and copies nothing', async () => {
    const res = await copy('r', { dryRun: true });
    expect(res.body).toEqual({
      dryRun: true,
      paths: [url('r'), url('dest/r')],
      entries: 4,
      bytes: 5,
      crossDrive: false,
    });
    expect(h.exists('dest/r')).toBe(false);
  });

  it('never overwrites (409)', async () => {
    const res = await copy('r/a.md', { name: 'x.md' });
    expect([res.status, res.body.code]).toEqual([409, 'SERVER_CONFLICT']);
    expect(text('dest/x.md')).toBe('x');
  });

  it('refuses a copy over files.copyMaxMb (413)', async () => {
    h.harnessMocks.config.files.copyMaxMb = 4 / 1024 / 1024;
    const res = await copy('r', {});
    expect([res.status, res.body.code]).toEqual([413, 'SERVER_TOO_LARGE']);
    expect(h.exists('dest/r')).toBe(false);
  });

  it('refuses a folder below itself (400)', async () => {
    const res = await h.post(app, 'copy', 'r', {
      destination: url('r/sub'),
      name: 'r2',
    });
    expect([res.status, res.body.code]).toEqual([400, 'SERVER_INVALID_PATH']);
  });

  it.each([
    ['a folder', 'r', ''],
    ['a file', 'r/a.md', 'r'],
  ])(
    'answers 409 for %s copied onto itself, where the dialog opens (#351 finding 5)',
    async (_label, source, into) => {
      const res = await h.post(app, 'copy', source, { destination: url(into) });
      expect([res.status, res.body.code]).toEqual([409, 'SERVER_CONFLICT']);
    },
  );

  it.each([
    ['a .. segment', () => `${url('dest')}/../r`, 'x'],
    ['a bad name', () => url('dest'), 'a/b'],
  ])('refuses a destination with %s (400)', async (_label, dest, name) => {
    const res = await h.post(app, 'copy', 'r/a.md', {
      destination: dest(),
      name,
    });
    expect([res.status, res.body.code]).toEqual([400, 'SERVER_INVALID_PATH']);
  });

  it('needs the destination folder (404)', async () => {
    const res = await h.post(app, 'copy', 'r', { destination: url('none') });
    expect([res.status, res.body.code]).toEqual([404, 'SERVER_NOT_FOUND']);
  });
});

describe('pathCopy mechanics', () => {
  it('builds the copy in a hidden temporary sibling, renamed into place', async () => {
    const rename = fsp.rename.bind(fsp);
    const seen: string[] = [];
    vi.spyOn(fsp, 'rename').mockImplementation(async (from, to) => {
      seen.push(path.basename(String(from)));
      expect(h.exists('dest/r')).toBe(false);
      return rename(from, to);
    });
    await copy('r', {});
    expect(seen).toEqual([
      expect.stringMatching(/^\.r\.jeeves-tmp-[0-9a-f]{12}$/),
    ]);
  });

  it('removes the temporary copy and leaves nothing when copying fails', async () => {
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
  });
});

describe('pathCopy scopes and links', () => {
  const scopes = (allow: string[]) => ({
    allow,
    deny: [],
    explicitAllow: [],
    explicitDeny: [],
  });

  it('refuses a destination outside the caller’s scopes (403)', async () => {
    const scoped = await h.operationsApp({
      scopes: scopes([`${url('r')}/**`]),
    });
    const res = await copy('r/a.md', {}, scoped);
    expect([res.status, res.body.code]).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
    await scoped.close();
  });

  it('refuses a destination outside the scopes before saying whether it exists', async () => {
    h.writeFiles({ 'secret/a.md': 's' });
    const scoped = await h.operationsApp({
      scopes: scopes([`${url('r')}/**`]),
    });
    const res = await h.post(scoped, 'copy', 'r/a.md', {
      destination: url('secret'),
    });
    expect([res.status, res.body.code]).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
    await scoped.close();
  });

  it('carries a link to a sibling over as a link into the copy', async () => {
    h.linkFolder(path.join(h.content, 'r', 'sub'), 'r/link');
    expect((await copy('r', {})).status).toBe(200);
    const copied = path.join(h.content, 'dest', 'r', 'link');
    expect(fs.lstatSync(copied).isSymbolicLink()).toBe(true);
    expect(fs.realpathSync(copied)).toBe(
      fs.realpathSync(path.join(h.content, 'dest', 'r', 'sub')),
    );
  });

  it('refuses a tree with a link outside the caller’s scopes, naming it', async () => {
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
  });

  it('refuses a tree with a broken link', async () => {
    h.writeFiles({ 'gone/g.md': 'g' });
    h.linkFolder(path.join(h.content, 'gone'), 'r/link');
    fs.rmSync(path.join(h.content, 'gone'), { recursive: true });
    const res = await copy('r', {});
    expect([res.status, res.body.code]).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
  });

  it('refuses a copy whose entry would land on a denied path, naming it', async () => {
    const scoped = await h.operationsApp({
      scopes: {
        allow: [`${url('r')}/**`, `${url('dest')}/**`],
        deny: [`${url('dest/r/sub')}/**`],
        explicitAllow: [],
        explicitDeny: [],
      },
    });
    const res = await copy('r', {}, scoped);
    expect(res.body.message).toBe(
      `Path is outside your access scope (${url('dest/r/sub')})`,
    );
    expect(h.exists('dest/r')).toBe(false);
    await scoped.close();
  });

  // Only where roots are configured folders: on Windows every drive is a
  // root, so a link elsewhere on the disk still leads inside the roots.
  it.skipIf(process.platform === 'win32')(
    'refuses a tree with a link that leads outside the roots',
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
