import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { scopesAt } from '../../auth/scopeLevels.js';
import type { AccessMode, NormalizedScopes } from '../../config/types.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { MASKED_500, testApp } from '../../testing/testApp.js';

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

async function buildApp(
  accessMode: AccessMode,
  scopes: NormalizedScopes | null = null,
): Promise<FastifyInstance> {
  const app = testApp();
  app.addHook('preHandler', (request, _reply, done) => {
    request.accessMode = accessMode;
    request.scopes = scopesAt(scopes, 'read');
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

  it(
    'reports a write failure with 500, leaving the old content and no temporary file (Decision 94)',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A write that fails half way destroys the old file, or says that it worked.',
      },
    },
    async () => {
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
    },
  );

  it(
    'writes the real file through a linked folder and keeps the link (Decision 104)',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Writing through a link replaces the link and leaves the real file as it was.',
      },
    },
    async () => {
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
    },
  );
});
