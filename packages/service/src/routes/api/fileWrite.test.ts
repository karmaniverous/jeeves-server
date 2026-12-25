/**
 * Route tests for PUT /api/file/* (whole-file writes): insider gate,
 * scope enforcement (#271), validation and the write itself.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { scopeListOf } from '../../auth/scopeAccess.js';
import type { AccessMode, NormalizedScopes } from '../../config/types.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { MASKED_500, serverError, testApp } from '../../testing/testApp.js';

let tmpDir = '';

vi.mock('../../config/index.js', () => ({
  getConfig: () => ({ roots: {}, configPath: '/nowhere/config.json' }),
}));
// The events the handler logs (`file_written`, `file_block_edited`).
const logged = vi.hoisted((): Record<string, unknown>[] => []);
// Set to make the event log fail, as a full disk would.
const failLog = vi.hoisted(() => ({ on: false }));
vi.mock('../../services/operationEvents.js', () => ({
  logOperationEvent: (event: Record<string, unknown>) => {
    if (failLog.on) throw new Error('disk full');
    logged.push(event);
  },
}));
vi.mock('../../util/platform.js', () => ({
  getRoots: () => [],
  urlPathToFs: (reqPath: string) => {
    const [root, ...rest] = reqPath.split('/');
    return root === 'j' ? path.join(tmpDir, ...rest) : null;
  },
}));

const { fileWriteHandlers } = await import('./fileWrite.js');
const { withFileLock, withTreeLock } =
  await import('../../util/lockManager.js');

/** Hold a lock until the returned `release` is called. */
function holdLock(lock: (fn: () => Promise<void>) => Promise<void>) {
  let release: () => void = () => undefined;
  const held = lock(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  return {
    held,
    release: () => {
      release();
    },
  };
}

const contentScope: NormalizedScopes = {
  allow: ['/j/content/**'],
  deny: [],
  explicitAllow: [],
  explicitDeny: [],
};

async function buildApp(
  accessMode: AccessMode,
  scopes: NormalizedScopes | null = null,
): Promise<FastifyInstance> {
  const app = testApp();
  app.addHook('preHandler', (request, _reply, done) => {
    request.accessMode = accessMode;
    request.scopes = scopeListOf(scopes);
    done();
  });
  await app.register(catalogRoutes(fileWriteHandlers));
  await app.ready();
  return app;
}

const put = (app: FastifyInstance, url: string, payload: unknown) =>
  app.inject({ method: 'PUT', url, payload: payload as object });

describe('PUT /api/file/*', () => {
  let app: FastifyInstance;

  beforeEach(() => {
    logged.length = 0;
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-write-'));
    fs.mkdirSync(path.join(tmpDir, 'content'));
    fs.mkdirSync(path.join(tmpDir, 'config'));
    fs.writeFileSync(path.join(tmpDir, 'content', 'a.md'), 'old');
    fs.writeFileSync(path.join(tmpDir, 'config', 'x.json'), 'secret');
  });

  afterEach(async () => {
    await app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const read = (rel: string) => fs.readFileSync(path.join(tmpDir, rel), 'utf8');

  it('rejects outsiders with 403', async () => {
    app = await buildApp('outsider');
    const res = await put(app, '/api/file/j/content/a.md', { content: 'x' });
    expect(res.statusCode).toBe(403);
    expect(read('content/a.md')).toBe('old');
  });

  it('rejects an out-of-scope target with 403 and leaves it untouched', async () => {
    app = await buildApp('insider', contentScope);
    const res = await put(app, '/api/file/j/config/x.json', {
      content: 'pwned',
    });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual(
      serverError('SERVER_OUT_OF_SCOPE', 'Path is outside your access scope'),
    );
    expect(read('config/x.json')).toBe('secret');
  });

  it('writes an in-scope file', async () => {
    app = await buildApp('insider', contentScope);
    const res = await put(app, '/api/file/j/content/a.md', {
      content: 'new ✓',
    });
    expect(res.statusCode).toBe(200);
    // The browse path, never the file system path (#351 finding 30).
    expect(res.json()).toMatchObject({
      ok: true,
      path: '/j/content/a.md',
      size: 7,
    });
    expect(read('content/a.md')).toBe('new ✓');
  });

  it.each([
    ['unmapped root', '/api/file/x/a.md', 404],
    ['missing file', '/api/file/j/content/missing.md', 404],
    ['directory', '/api/file/j/content', 400],
  ])('rejects %s', async (_label, url, status) => {
    app = await buildApp('insider');
    const res = await put(app, url, { content: 'x' });
    expect(res.statusCode).toBe(status);
  });

  it('requires string content', async () => {
    app = await buildApp('insider');
    const res = await put(app, '/api/file/j/content/a.md', { content: 42 });
    expect(res.statusCode).toBe(400);
    expect(read('content/a.md')).toBe('old');
  });

  it('waits for the per-file lock block mutations hold (Decision 15)', async () => {
    app = await buildApp('insider');
    const file = path.resolve(tmpDir, 'content', 'a.md');
    const { held, release } = holdLock((fn) => withFileLock(file, fn));
    const pending = put(app, '/api/file/j/content/a.md', { content: 'new' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(read('content/a.md')).toBe('old');

    release();
    await held;
    expect((await pending).statusCode).toBe(200);
    expect(read('content/a.md')).toBe('new');
  });

  // Only Windows names one file by two cases; elsewhere they are two files.
  it.skipIf(process.platform !== 'win32')(
    'shares the file lock with another case of the path (Windows)',
    async () => {
      app = await buildApp('insider');
      const file = path.join(tmpDir, 'content', 'a.md');
      const { held, release } = holdLock((fn) => withFileLock(file, fn));
      const pending = put(app, '/api/file/j/CONTENT/A.md', { content: 'new' });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(read('content/a.md')).toBe('old');

      release();
      await held;
      expect((await pending).statusCode).toBe(200);
      expect(read('content/a.md')).toBe('new');
    },
  );

  it('answers 404 and makes nothing when the file goes while the write waits', async () => {
    app = await buildApp('insider');
    const file = path.join(tmpDir, 'content', 'a.md');
    const { held, release } = holdLock((fn) => withFileLock(file, fn));
    const pending = put(app, '/api/file/j/content/a.md', { content: 'new' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    // What a delete holding the lock does.
    fs.rmSync(file);

    release();
    await held;
    expect((await pending).statusCode).toBe(404);
    expect(fs.existsSync(file)).toBe(false);
  });

  it('waits for a folder operation on a folder above the file', async () => {
    app = await buildApp('insider');
    const { held, release } = holdLock((fn) =>
      withTreeLock([path.join(tmpDir, 'content')], fn),
    );
    const pending = put(app, '/api/file/j/content/a.md', { content: 'new' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(read('content/a.md')).toBe('old');

    release();
    await held;
    expect((await pending).statusCode).toBe(200);
    expect(read('content/a.md')).toBe('new');
  });

  it('reports a write failure with 500, leaving the old content and no temporary file (Decision 94)', async () => {
    app = await buildApp('insider');
    const file = path.join(tmpDir, 'content', 'a.md');
    const before = fs.readFileSync(file, 'utf8');
    const spy = vi
      .spyOn(fs.promises, 'rename')
      .mockRejectedValueOnce(new Error('disk full'));
    const res = await put(app, '/api/file/j/content/a.md', { content: 'x' });
    spy.mockRestore();
    expect(res.statusCode).toBe(500);
    // A file system error is masked: its message names the path.
    expect(res.json()).toEqual(MASKED_500);
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
    expect(
      fs.readdirSync(path.dirname(file)).filter((n) => n.startsWith('.')),
    ).toEqual([]);
    expect(logged).toEqual([]);
  });

  it('writes the real file through a linked folder and keeps the link (Decision 104)', async () => {
    app = await buildApp('insider');
    const link = path.join(tmpDir, 'linked');
    fs.symlinkSync(
      path.join(tmpDir, 'content'),
      link,
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    const res = await put(app, '/api/file/j/linked/a.md', { content: 'new' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ path: '/j/linked/a.md' });
    expect(read('content/a.md')).toBe('new');
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    expect(fs.readdirSync(path.join(tmpDir, 'content'))).toEqual(['a.md']);
  });

  it('answers the write even when its event cannot be logged', async () => {
    app = await buildApp('insider');
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    failLog.on = true;
    try {
      const res = await put(app, '/api/file/j/content/a.md', { content: 'x' });
      expect(res.statusCode).toBe(200);
      expect(read('content/a.md')).toBe('x');
      expect(said).toHaveBeenCalledWith(
        '[events] file_written of /j/content/a.md was not logged:',
        'disk full',
      );
    } finally {
      failLog.on = false;
      said.mockRestore();
    }
  });

  it('logs file_written with the path, size and hash, never the content (Decision 98)', async () => {
    app = await buildApp('insider');
    const res = await put(app, '/api/file/j/content/a.md', {
      content: 'héllo\n',
    });
    expect(res.statusCode).toBe(200);
    const { size, sha256 } = res.json<{ size: number; sha256: string }>();
    expect(logged).toEqual([
      {
        kind: 'file_written',
        actor: 'unknown',
        path: '/j/content/a.md',
        size,
        sha256,
      },
    ]);
    expect(size).toBe(7);
  });
});
