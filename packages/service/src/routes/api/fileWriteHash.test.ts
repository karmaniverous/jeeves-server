/**
 * `fileWrite`'s `expectedSha256` under the file lock (Decision 78, T13a): the hash is compared with the file as it is once the lock is held, so a change made by whoever held the lock is never overwritten; a matching hash writes and the reply's `sha256` is the new bytes'.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';
import { waitFor } from '../../testing/waitFor.js';
import type * as LockManager from '../../util/lockManager.js';

let tmpDir = '';

vi.mock('../../config/index.js', () => ({
  getConfig: () => ({ roots: {}, configPath: '/nowhere/config.json' }),
}));
// The events the handler logs (`file_written`, `file_block_edited`).
const logged = vi.hoisted((): Record<string, unknown>[] => []);
vi.mock('../../services/operationEvents.js', () => ({
  logOperationEvent: (event: Record<string, unknown>) => {
    logged.push(event);
  },
}));
// Every file lock asked for, so a test can see a write wait on one.
const lockCalls = vi.hoisted((): string[] => []);
vi.mock('../../util/lockManager.js', async (importOriginal) => {
  const real = await importOriginal<typeof LockManager>();
  return {
    ...real,
    withFileLock: (...args: Parameters<typeof real.withFileLock>) => {
      lockCalls.push(args[0]);
      return real.withFileLock(...args);
    },
    // The write locks the path as spelt and its real path (Decision 112).
    withFileLocks: (...args: Parameters<typeof real.withFileLocks>) => {
      lockCalls.push(...args[0]);
      return real.withFileLocks(...args);
    },
  };
});
vi.mock('../../util/platform.js', () => ({
  getRoots: () => [],
  urlPathToFs: (reqPath: string) => {
    const [root, ...rest] = reqPath.split('/');
    return root === 'j' ? path.join(tmpDir, ...rest) : null;
  },
}));

const { fileWriteHandlers } = await import('./fileWrite.js');
const { withFileLock } = await import('../../util/lockManager.js');

const hash = (text: string) =>
  crypto.createHash('sha256').update(text).digest('hex');

let app: FastifyInstance;
let file = '';

beforeEach(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-hash-'));
  file = path.join(tmpDir, 'a.md');
  fs.writeFileSync(file, 'read\n');
  app = testApp();
  app.addHook('preHandler', (request, _reply, done) => {
    request.accessMode = 'insider';
    done();
  });
  await app.register(catalogRoutes(fileWriteHandlers));
  await app.ready();
});

afterEach(async () => {
  await app.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const write = (content: string, expectedSha256: string) =>
  app.inject({
    method: 'PUT',
    url: '/api/file/j/a.md',
    payload: { content, expectedSha256 },
  });

it('compares the hash once it holds the lock, after a change made under it', async () => {
  lockCalls.length = 0;
  let release: () => void = () => undefined;
  const held = withFileLock(
    file,
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  // Sent with the hash of the file as read; it waits for the lock.
  const pending = write('mine\n', hash('read\n'));
  // The holder's call, then the write's: it is waiting on this file's lock.
  await waitFor(() => {
    expect(lockCalls.filter((p) => p === file)).toHaveLength(2);
  });
  fs.writeFileSync(file, 'theirs\n');
  release();
  await held;
  const res = await pending;
  expect([res.statusCode, res.json<{ code: string }>().code]).toEqual([
    409,
    'SERVER_CONFLICT',
  ]);
  expect(fs.readFileSync(file, 'utf8')).toBe('theirs\n');
});

it('writes over a matching hash, any case, and answers the new hash', async () => {
  const res = await write('mine\n', hash('read\n').toUpperCase());
  expect(res.statusCode).toBe(200);
  expect(res.json()).toMatchObject({ size: 5, sha256: hash('mine\n') });
  expect(fs.readFileSync(file, 'utf8')).toBe('mine\n');
});

it('refuses a value that is not a hex SHA-256 (400)', async () => {
  const res = await write('mine\n', 'abc');
  expect(res.json<{ code: string }>().code).toBe('FST_ERR_VALIDATION');
  expect(fs.readFileSync(file, 'utf8')).toBe('read\n');
});
