/**
 * `fileMutate` under the path lock manager (Decision 39, "Locks"): a block
 * edit waits for the file's lock under another case (Windows), and for a folder
 * operation on a folder above the file.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { withFileLock, withTreeLock } from '../../util/lockManager.js';
import { createReply, setupRoute } from './fileMutations.testHelpers.js';

vi.mock('../../config/index.js', () => ({
  getConfig: vi.fn(() => ({ roots: {} })),
}));

let mockFsPath: string | null = null;
vi.mock('../../util/platform.js', () => ({
  getRoots: vi.fn(() => []),
  urlPathToFs: vi.fn(() => mockFsPath),
}));

const editLine = {
  action: 'edit-block',
  startLine: 1,
  endLine: 1,
  content: 'new\n',
};

describe('fileMutate under the lock manager', () => {
  let tmpDir: string;
  let testFile: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-mutate-lock-'));
    fs.mkdirSync(path.join(tmpDir, 'docs'));
    testFile = path.join(tmpDir, 'docs', 'a.md');
    fs.writeFileSync(testFile, 'old\n');
    mockFsPath = testFile;
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  /** Start a block edit while `lock` holds, then release it. */
  async function editWhileHeld(
    lock: (fn: () => Promise<void>) => Promise<void>,
  ) {
    let release: () => void = () => undefined;
    const held = lock(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const handler = await setupRoute();
    const reply = createReply();
    const pending = handler(
      {
        accessMode: 'insider',
        params: { '*': 'j/docs/a.md' },
        body: editLine,
      },
      reply,
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    const whileHeld = fs.readFileSync(testFile, 'utf8');

    release();
    await held;
    await pending;
    return { whileHeld, reply };
  }

  // Only Windows names one file by two cases; elsewhere they are two files.
  it.skipIf(process.platform !== 'win32')(
    'waits for the file lock held under another case (Windows)',
    async () => {
      // The request names the file in upper case.
      mockFsPath = path.join(tmpDir, 'DOCS', 'A.md');
      const { whileHeld, reply } = await editWhileHeld((fn) =>
        withFileLock(testFile, fn),
      );
      expect(whileHeld).toBe('old\n');
      expect(reply.sentData).toHaveProperty('ok', true);
      expect(fs.readFileSync(testFile, 'utf8')).toBe('new\n');
    },
  );

  it('waits for a folder operation on a folder above the file', async () => {
    const { whileHeld, reply } = await editWhileHeld((fn) =>
      withTreeLock([path.join(tmpDir, 'docs')], fn),
    );
    expect(whileHeld).toBe('old\n');
    expect(reply.sentData).toHaveProperty('ok', true);
    expect(fs.readFileSync(testFile, 'utf8')).toBe('new\n');
  });
});
