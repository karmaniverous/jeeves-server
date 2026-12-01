// @vitest-environment node
/**
 * The diagram hash key: created once in the cache folder and reused after,
 * a file that isn't a key replaced, two processes starting together left
 * with the same key, and an unwritable folder survived (in memory only).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { diagramHashKey, loadDiagramHashKey } from './diagramHashKey.js';

let dir: string;
const keyFile = () => path.join(dir, 'hash-key');

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hash-key-'));
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('loadDiagramHashKey', () => {
  it('creates a key in the folder and uses the stored one after', () => {
    loadDiagramHashKey(dir);
    const first = Buffer.from(diagramHashKey());
    expect(first).toHaveLength(32);
    expect(fs.readFileSync(keyFile())).toEqual(first);
    loadDiagramHashKey(dir);
    expect(diagramHashKey()).toEqual(first);
  });

  it('replaces a file that is not a key', () => {
    fs.writeFileSync(keyFile(), 'short');
    loadDiagramHashKey(dir);
    expect(diagramHashKey()).toHaveLength(32);
    expect(fs.readFileSync(keyFile())).toEqual(diagramHashKey());
  });

  it("uses the other process's key when it wrote first", () => {
    const winner = Buffer.alloc(32, 7);
    const write = fs.writeFileSync.bind(fs);
    // The other process writes its key between our read and our write.
    vi.spyOn(fs, 'writeFileSync').mockImplementationOnce(() => {
      write(keyFile(), winner);
      throw Object.assign(new Error('exists'), { code: 'EEXIST' });
    });
    loadDiagramHashKey(dir);
    expect(diagramHashKey()).toEqual(winner);
    expect(fs.readFileSync(keyFile())).toEqual(winner);
  });

  it('keeps a key in memory when the folder is not writable', () => {
    const error = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    loadDiagramHashKey(path.join(dir, 'missing', 'folder'));
    expect(diagramHashKey()).toHaveLength(32);
    expect(error).toHaveBeenCalledWith(
      '[diagramHashKey] write failed:',
      expect.any(String),
    );
  });
});
