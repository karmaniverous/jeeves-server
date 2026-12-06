// @vitest-environment node
/**
 * The write path keeps a private file private while it writes (#361 review): the temporary sibling already has the old file's mode when the content goes into it, so a file kept `0o600` (the config, OAuth credentials) is never readable by others beside it, in either entry.
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { replaceFile, replaceFileSync } from './replaceFile.js';

let dir: string;
let file: string;

beforeEach(() => {
  dir = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'replace-file-mode-')),
  );
  file = path.join(dir, 'secret.json');
  fs.writeFileSync(file, 'old');
  fs.chmodSync(file, 0o600);
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** The mode of the one temporary sibling in the folder, as it is now. */
const tempMode = (): number => {
  const temp = fs.readdirSync(dir).find((n) => n !== 'secret.json');
  if (!temp) throw new Error('no temporary file');
  return fs.statSync(path.join(dir, temp)).mode & 0o777;
};

// Windows keeps only the read-only bit of a mode.
it.skipIf(process.platform === 'win32')(
  'gives the temporary file the old mode before writing (asynchronous)',
  async () => {
    const open = fsp.open.bind(fsp);
    const seen: number[] = [];
    vi.spyOn(fsp, 'open').mockImplementation(async (...args) => {
      const handle = await open(...args);
      const write = handle.writeFile.bind(handle);
      handle.writeFile = (...data) => {
        seen.push(tempMode());
        return write(...data);
      };
      return handle;
    });
    await replaceFile(file, 'new');
    expect(seen).toEqual([0o600]);
    expect(fs.readFileSync(file, 'utf8')).toBe('new');
  },
);

it.skipIf(process.platform === 'win32')(
  'gives the temporary file the old mode before writing (synchronous)',
  () => {
    const write = fs.writeFileSync.bind(fs);
    const seen: number[] = [];
    vi.spyOn(fs, 'writeFileSync').mockImplementation((...args) => {
      seen.push(tempMode());
      write(...args);
    });
    replaceFileSync(file, 'new');
    expect(seen).toEqual([0o600]);
    expect(fs.readFileSync(file, 'utf8')).toBe('new');
  },
);
