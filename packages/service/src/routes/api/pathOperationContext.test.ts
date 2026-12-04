/**
 * `sourceTree`: an operation's source that isn't there is 404; any other
 * file system failure reaching it is not turned into a 404 (it is thrown as
 * it is, so the caller sees a server error rather than "not found").
 * The other failure is made by hand: a path beneath a file fails
 * `ENOTDIR` on POSIX but `ENOENT` on Windows.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, describe, expect, it, vi } from 'vitest';

import type * as PathTree from '../../services/pathTree.js';
import { sourceTree } from './pathOperationContext.js';

/** The failure the next scan throws in place of scanning, if any. */
const failure = vi.hoisted((): { next?: NodeJS.ErrnoException } => ({}));
vi.mock('../../services/pathTree.js', async (importOriginal) => {
  const real = await importOriginal<typeof PathTree>();
  return {
    ...real,
    scanTree: (top: string) => {
      const error = failure.next;
      failure.next = undefined;
      return error ? Promise.reject(error) : real.scanTree(top);
    },
  };
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'source-tree-'));
const file = path.join(dir, 'file.txt');
fs.writeFileSync(file, 'x');
afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('sourceTree', () => {
  it('scans a source that is there', async () => {
    const tree = await sourceTree({ fsPath: file, url: '/d/file.txt' });
    expect(tree.entries).toHaveLength(1);
  });

  it('answers 404 for a source that is not there', async () => {
    await expect(
      sourceTree({ fsPath: path.join(dir, 'missing'), url: '/d/missing' }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'SERVER_NOT_FOUND' });
  });

  it('throws any other failure as it is, never as 404', async () => {
    failure.next = Object.assign(new Error('denied'), { code: 'EACCES' });
    await expect(
      sourceTree({ fsPath: file, url: '/d/file.txt' }),
    ).rejects.toMatchObject({ code: 'EACCES' });
  });
});
