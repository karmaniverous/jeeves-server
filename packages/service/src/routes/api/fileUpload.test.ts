/**
 * `fileUpload`'s handler (Decisions 43, 46): a new file of the raw body, empty or not; the same rules as `fileCreate` (never over an existing path, the folder must exist, refused names and `.git`, insiders within their scopes); a body over `files.uploadMaxMb` refused even without a declared length; the checks and the write in one hold of the file lock (T13a); the `path_created` event and the listing-cache drop (T12c).
 */

import fs from 'node:fs';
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
  h.writeFiles({ 'docs/old.md': 'old' });
  app = await h.operationsApp();
});

afterEach(async () => {
  await app.close();
  h.removeContent();
});

const read = (rel: string) => fs.readFileSync(path.join(h.content, rel));
const MiB = 1024 * 1024;

describe('fileUpload', () => {
  it('writes the body as it is and answers the path and size', async () => {
    const bytes = Buffer.from([0, 255, 13, 10, 1]);
    const res = await h.upload(app, 'docs/a.bin', bytes);
    expect(res).toEqual({
      status: 200,
      body: { created: `/${h.browse('docs/a.bin')}`, size: 5 },
    });
    expect(read('docs/a.bin').equals(bytes)).toBe(true);
  });

  it('writes an empty file from an empty body', async () => {
    const res = await h.upload(app, 'docs/empty.bin', Buffer.alloc(0));
    expect(res.body).toMatchObject({ size: 0 });
    expect(read('docs/empty.bin').length).toBe(0);
  });

  it('never overwrites (409) and leaves the file as it was', async () => {
    const res = await h.upload(app, 'docs/old.md', Buffer.from('new'));
    expect([res.status, res.body.code]).toEqual([409, 'SERVER_CONFLICT']);
    expect(read('docs/old.md').toString()).toBe('old');
    expect(h.harnessMocks.events).toEqual([]);
  });

  it('needs the folder (404)', async () => {
    const res = await h.upload(app, 'nowhere/a.bin', Buffer.from('x'));
    expect([res.status, res.body.code]).toEqual([404, 'SERVER_NOT_FOUND']);
  });

  it.each([
    ['a reserved name', 'docs/CON', 400, 'SERVER_INVALID_PATH'],
    ['a .git folder', 'repo/.git/x', 403, 'SERVER_FORBIDDEN'],
  ])('refuses %s', async (_what, rel, status, code) => {
    h.writeFiles({ 'repo/.git/HEAD': 'ref' });
    const res = await h.upload(app, rel, Buffer.from('x'));
    expect([res.status, res.body.code]).toEqual([status, code]);
    expect(h.exists(rel)).toBe(false);
  });

  it('refuses a body over files.uploadMaxMb (413), writing nothing', async () => {
    h.harnessMocks.config.files.uploadMaxMb = 1;
    expect(
      (await h.upload(app, 'docs/max.bin', Buffer.alloc(MiB))).status,
    ).toBe(200);
    const res = await h.upload(app, 'docs/big.bin', Buffer.alloc(MiB + 1));
    expect([res.status, res.body.code]).toEqual([413, 'SERVER_TOO_LARGE']);
    expect(res.body.message).toContain('files.uploadMaxMb');
    expect(h.exists('docs/big.bin')).toBe(false);
  });

  it('logs path_created and drops the folder listing', async () => {
    await h.upload(app, 'docs/new.bin', Buffer.from('n'));
    expect(h.harnessMocks.events).toEqual([
      {
        kind: 'path_created',
        actor: 'ins@x.test',
        paths: [`/${h.browse('docs/new.bin')}`],
        entries: 1,
      },
    ]);
    expect(h.harnessMocks.invalidated).toEqual([
      path.join(h.content, 'docs', 'new.bin'),
    ]);
  });
});

describe('fileUpload under the file lock (T13a)', () => {
  it('waits for the lock, then checks the folder inside it', async () => {
    h.writeFiles({ 'fresh/keep.md': 'k' });
    let release = () => {};
    const held = withFileLock(
      path.join(h.content, 'fresh', 'up.bin'),
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    let done = false;
    const uploading = h
      .upload(app, 'fresh/up.bin', Buffer.from('x'))
      .then((res) => {
        done = true;
        return res;
      });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(done).toBe(false);
    // The folder goes while the upload waits: a check made before the
    // lock would let the write fail with a bare 500.
    fs.rmSync(path.join(h.content, 'fresh'), { recursive: true });
    release();
    await held;
    const res = await uploading;
    expect([res.status, res.body.code]).toEqual([404, 'SERVER_NOT_FOUND']);
  });
});

describe('fileUpload callers', () => {
  it('refuses a share credential (403 SERVER_INSIDER_REQUIRED)', async () => {
    const outsider = await h.operationsApp({ accessMode: 'outsider' });
    const res = await h.upload(outsider, 'docs/new.bin', Buffer.from('x'));
    expect([res.status, res.body.code]).toEqual([
      403,
      'SERVER_INSIDER_REQUIRED',
    ]);
    await outsider.close();
  });

  it('refuses a path outside the caller’s scopes (403)', async () => {
    const scoped = await h.operationsApp({
      scopes: {
        allow: [`/${h.browse('docs')}/**`],
        deny: [],
        explicitAllow: [],
        explicitDeny: [],
      },
    });
    expect(
      (await h.upload(scoped, 'docs/in.bin', Buffer.from('x'))).status,
    ).toBe(200);
    const res = await h.upload(scoped, 'other.bin', Buffer.from('x'));
    expect([res.status, res.body.code]).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
    await scoped.close();
  });
});
