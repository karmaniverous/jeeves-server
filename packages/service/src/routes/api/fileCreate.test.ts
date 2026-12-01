/**
 * `fileCreate` and `directoryCreate` (Decisions 39, 43): a new file empty, with text or with base64 bytes up to the cap; a new folder; never over an existing path (409); the parent must exist; refused names, scopes and the server's own files; insiders only; the `path_created` event and the listing-cache drop.
 */

import crypto from 'node:crypto';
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

describe('fileCreate', () => {
  it('creates an empty file and answers its path, size and hash', async () => {
    const res = await h.post(app, 'create-file', 'docs/new.md');
    expect(res).toEqual({
      status: 200,
      body: {
        created: `/${h.browse('docs/new.md')}`,
        size: 0,
        sha256: crypto.createHash('sha256').digest('hex'),
      },
    });
    expect(read('docs/new.md').length).toBe(0);
  });

  it('writes text content as UTF-8', async () => {
    const res = await h.post(app, 'create-file', 'docs/a.md', {
      content: 'héllo',
    });
    expect(res.body).toMatchObject({ size: 6 });
    expect(read('docs/a.md').toString('utf8')).toBe('héllo');
  });

  it('writes base64 bytes as they decode', async () => {
    const bytes = Buffer.from([0, 255, 1, 2]);
    const res = await h.post(app, 'create-file', 'docs/a.bin', {
      contentBase64: bytes.toString('base64'),
    });
    expect(res.body).toMatchObject({
      size: 4,
      sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    });
    expect(read('docs/a.bin').equals(bytes)).toBe(true);
  });

  it('refuses base64 over files.createBase64MaxBytes (413), writing nothing', async () => {
    h.harnessMocks.config.files.createBase64MaxBytes = 3;
    const res = await h.post(app, 'create-file', 'docs/a.bin', {
      contentBase64: Buffer.from([1, 2, 3, 4]).toString('base64'),
    });
    expect([res.status, res.body.code]).toEqual([413, 'SERVER_TOO_LARGE']);
    expect(h.exists('docs/a.bin')).toBe(false);
  });

  it('never overwrites (409) and leaves the file as it was', async () => {
    const res = await h.post(app, 'create-file', 'docs/old.md', {
      content: 'new',
    });
    expect([res.status, res.body.code]).toEqual([409, 'SERVER_CONFLICT']);
    expect(read('docs/old.md').toString()).toBe('old');
    expect(h.harnessMocks.events).toEqual([]);
  });

  it('needs the folder (404)', async () => {
    const res = await h.post(app, 'create-file', 'nowhere/a.md');
    expect([res.status, res.body.code]).toEqual([404, 'SERVER_NOT_FOUND']);
  });

  it('refuses a file as the folder (400)', async () => {
    const res = await h.post(app, 'create-file', 'docs/old.md/a.md');
    expect([res.status, res.body.code]).toEqual([
      400,
      'SERVER_NOT_A_DIRECTORY',
    ]);
  });

  it.each(['CON', 'nul.txt', 'trailing.', 'trailing ', 'bell\u0007'])(
    'refuses the name %j (400)',
    async (name) => {
      const res = await h.post(
        app,
        'create-file',
        `docs/${encodeURIComponent(name)}`,
      );
      expect([res.status, res.body.code]).toEqual([400, 'SERVER_INVALID_PATH']);
    },
  );

  it('refuses a .git folder (403)', async () => {
    h.writeFiles({ 'repo/.git/HEAD': 'ref' });
    const res = await h.post(app, 'create-file', 'repo/.git/x');
    expect([res.status, res.body.code]).toEqual([403, 'SERVER_FORBIDDEN']);
    expect(h.exists('repo/.git/x')).toBe(false);
  });

  it('logs path_created and drops the folder listing', async () => {
    await h.post(app, 'create-file', 'docs/new.md');
    expect(h.harnessMocks.events).toEqual([
      {
        kind: 'path_created',
        actor: 'ins@x.test',
        paths: [`/${h.browse('docs/new.md')}`],
        entries: 1,
      },
    ]);
    expect(h.harnessMocks.invalidated).toEqual([
      path.join(h.content, 'docs', 'new.md'),
    ]);
  });
});

describe('callers', () => {
  it('refuses a share credential (403 SERVER_INSIDER_REQUIRED)', async () => {
    const outsider = await h.operationsApp({ accessMode: 'outsider' });
    const res = await h.post(outsider, 'create-file', 'docs/new.md');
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
    expect((await h.post(scoped, 'create-file', 'docs/in.md')).status).toBe(
      200,
    );
    const res = await h.post(scoped, 'create-directory', 'other');
    expect([res.status, res.body.code]).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
    await scoped.close();
  });
});

describe('directoryCreate', () => {
  it('creates a folder', async () => {
    const res = await h.post(app, 'create-directory', 'docs/sub');
    expect(res).toEqual({
      status: 200,
      body: { created: `/${h.browse('docs/sub')}` },
    });
    expect(fs.statSync(path.join(h.content, 'docs/sub')).isDirectory()).toBe(
      true,
    );
  });

  it.each(['docs', 'docs/old.md'])('never replaces %s (409)', async (rel) => {
    const res = await h.post(app, 'create-directory', rel);
    expect([res.status, res.body.code]).toEqual([409, 'SERVER_CONFLICT']);
  });

  it('needs the parent folder (404)', async () => {
    const res = await h.post(app, 'create-directory', 'a/b');
    expect([res.status, res.body.code]).toEqual([404, 'SERVER_NOT_FOUND']);
    expect(h.exists('a')).toBe(false);
  });
});
