import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { mapDirectoryEntry } from './directory.js';

describe('directory entry mapping', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-dir-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns itemCount for directory entries', async () => {
    const subDir = path.join(tmpDir, 'sub');
    fs.mkdirSync(subDir);
    fs.writeFileSync(path.join(subDir, 'a.txt'), 'a');
    fs.writeFileSync(path.join(subDir, 'b.txt'), 'b');

    const entries = fs.readdirSync(tmpDir, { withFileTypes: true });
    const dirEntry = entries.find((e) => e.name === 'sub');
    expect(dirEntry).toBeDefined();
    const mapped = await mapDirectoryEntry(dirEntry!, tmpDir);
    expect(mapped.type).toBe('directory');
    expect(mapped.itemCount).toBe(2);
  });

  it('returns null itemCount for file entries', async () => {
    fs.writeFileSync(path.join(tmpDir, 'file.txt'), 'content');
    const entries = fs.readdirSync(tmpDir, { withFileTypes: true });
    const fileEntry = entries.find((e) => e.name === 'file.txt');
    expect(fileEntry).toBeDefined();
    const mapped = await mapDirectoryEntry(fileEntry!, tmpDir);
    expect(mapped.type).toBe('file');
    expect(mapped.itemCount).toBeNull();
    expect(mapped.size).toBeGreaterThan(0);
  });

  it('counts mixed contents (files + subdirectories)', async () => {
    const subDir = path.join(tmpDir, 'mixed');
    fs.mkdirSync(subDir);
    fs.writeFileSync(path.join(subDir, 'file1.txt'), 'a');
    fs.writeFileSync(path.join(subDir, 'file2.txt'), 'b');
    fs.mkdirSync(path.join(subDir, 'nested'));

    const entries = fs.readdirSync(tmpDir, { withFileTypes: true });
    const dirEntry = entries.find((e) => e.name === 'mixed');
    expect(dirEntry).toBeDefined();
    const mapped = await mapDirectoryEntry(dirEntry!, tmpDir);
    expect(mapped.itemCount).toBe(3);
  });

  it('returns null itemCount when directory read fails', async () => {
    // A real directory entry whose directory is gone by the time it's mapped.
    fs.mkdirSync(path.join(tmpDir, 'vanished'));
    const dirent = fs
      .readdirSync(tmpDir, { withFileTypes: true })
      .find((e) => e.name === 'vanished');
    expect(dirent?.isDirectory()).toBe(true);
    fs.rmSync(path.join(tmpDir, 'vanished'), { recursive: true });

    const mapped = await mapDirectoryEntry(dirent!, tmpDir);
    expect(mapped.itemCount).toBeNull();
    expect(mapped.mtime).toBeNull();
  });

  it('returns null itemCount for a directory replaced by a file before it is counted', async () => {
    // Listed as a directory; a file by the time it's stat'ed and counted.
    fs.mkdirSync(path.join(tmpDir, 'swapped'));
    const dirent = fs
      .readdirSync(tmpDir, { withFileTypes: true })
      .find((e) => e.name === 'swapped');
    expect(dirent?.isDirectory()).toBe(true);
    fs.rmSync(path.join(tmpDir, 'swapped'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'swapped'), 'now a file');

    const mapped = await mapDirectoryEntry(dirent!, tmpDir);
    expect(mapped.type).toBe('directory');
    // The stat succeeded (a date), the count did not.
    expect(mapped.mtime).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(mapped.itemCount).toBeNull();
    expect(mapped.size).toBeNull();
  });
});
