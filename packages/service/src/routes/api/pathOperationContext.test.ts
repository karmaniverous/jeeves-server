/**
 * `sourceTree`: an operation's source that isn't there is 404; any other
 * file system failure reaching it is not turned into a 404 (it is thrown as
 * it is, so the caller sees a server error rather than "not found").
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { sourceTree } from './pathOperationContext.js';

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
    // A path beneath a file: ENOTDIR, not ENOENT.
    await expect(
      sourceTree({ fsPath: path.join(file, 'child'), url: '/d/file.txt/c' }),
    ).rejects.toMatchObject({ code: 'ENOTDIR' });
  });
});
