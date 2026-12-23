// @vitest-environment node
/**
 * The write path (Decisions 94, 104, 107, 112): a file is replaced through a temporary sibling and a rename, so a failed write leaves the old content and no temporary file; a link is followed and kept; the old mode is kept; the asynchronous entry retries a rename another process refuses, the synchronous one does not.
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { waitFor } from '../testing/waitFor.js';
import { replaceFile, replaceFileSync } from './replaceFile.js';
import { isClaimedTemp, isTempSiblingName } from './tempSibling.js';

let dir: string;
let file: string;

beforeEach(() => {
  dir = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'replace-file-')),
  );
  file = path.join(dir, 'a.md');
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** An error as the file system throws it. */
const fsError = (code: string) => Object.assign(new Error(code), { code });

const names = () => fs.readdirSync(dir).sort();

describe('replaceFile', () => {
  it('replaces the content and leaves nothing but the file', async () => {
    fs.writeFileSync(file, 'old');
    await replaceFile(file, 'new');
    await replaceFile(file, Buffer.from([0xef, 0xbb, 0xbf, 0x61]));
    expect([...fs.readFileSync(file)]).toEqual([0xef, 0xbb, 0xbf, 0x61]);
    expect(names()).toEqual(['a.md']);
  });

  it('flushes the temporary file to disk before the rename (Decision 107)', async () => {
    fs.writeFileSync(file, 'old');
    const order: string[] = [];
    const probe = await fsp.open(file, 'r');
    const proto = Object.getPrototypeOf(probe) as typeof probe;
    await probe.close();
    vi.spyOn(proto, 'sync').mockImplementation(() => {
      order.push('sync');
      return Promise.resolve();
    });
    const rename = fsp.rename.bind(fsp);
    vi.spyOn(fsp, 'rename').mockImplementation((from, to) => {
      order.push('rename');
      return rename(from, to);
    });
    await replaceFile(file, 'new');
    expect(order).toEqual(['sync', 'rename']);
  });

  it('creates a file that is not there', async () => {
    await replaceFile(file, 'new');
    expect(fs.readFileSync(file, 'utf8')).toBe('new');
  });

  it('writes beside the real file through a linked folder', async () => {
    const real = path.join(dir, 'real');
    fs.mkdirSync(real);
    fs.writeFileSync(path.join(real, 'a.md'), 'old');
    const link = path.join(dir, 'link');
    fs.symlinkSync(
      real,
      link,
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    const temps: string[] = [];
    const rename = fsp.rename.bind(fsp);
    vi.spyOn(fsp, 'rename').mockImplementation((from, to) => {
      temps.push(String(from), String(to));
      return rename(from, to);
    });
    await replaceFile(path.join(link, 'a.md'), 'new');
    expect(temps[1]).toBe(path.join(real, 'a.md'));
    expect(path.dirname(temps[0])).toBe(real);
    expect(isTempSiblingName(path.basename(temps[0]))).toBe(true);
    expect(fs.readFileSync(path.join(real, 'a.md'), 'utf8')).toBe('new');
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
  });

  // A file link needs Developer Mode or a privilege on Windows; the linked
  // folder above covers the real-path resolution there.
  it.skipIf(process.platform === 'win32')(
    'follows a file link and keeps it a link',
    async () => {
      const target = path.join(dir, 'target.md');
      fs.writeFileSync(target, 'old');
      fs.symlinkSync(target, file);
      await replaceFile(file, 'new');
      expect(fs.lstatSync(file).isSymbolicLink()).toBe(true);
      expect(fs.readFileSync(target, 'utf8')).toBe('new');
    },
  );

  // Windows keeps only the read-only bit of a mode.
  it.skipIf(process.platform === 'win32')(
    "keeps the old file's mode",
    async () => {
      fs.writeFileSync(file, 'old');
      fs.chmodSync(file, 0o640);
      await replaceFile(file, 'new');
      expect(fs.statSync(file).mode & 0o7777).toBe(0o640);
    },
  );

  // Root writes a read-only file anyway (as an in-place write did), so the
  // refusal can't be seen when the suite runs as root (#361 review).
  it.skipIf(process.getuid?.() === 0)(
    'refuses a read-only file, as a write in place did',
    async () => {
      fs.writeFileSync(file, 'old');
      fs.chmodSync(file, 0o444);
      try {
        await expect(replaceFile(file, 'new')).rejects.toMatchObject({
          code: expect.stringMatching(/^E(ACCES|PERM)$/) as string,
        });
        expect(fs.readFileSync(file, 'utf8')).toBe('old');
        expect(names()).toEqual(['a.md']);
      } finally {
        fs.chmodSync(file, 0o644);
      }
    },
  );

  it.each(['EPERM', 'EBUSY'])(
    'tries a rename refused with %s again, then writes',
    async (code) => {
      fs.writeFileSync(file, 'old');
      const rename = vi
        .spyOn(fsp, 'rename')
        .mockRejectedValueOnce(fsError(code))
        .mockRejectedValueOnce(fsError(code));
      await replaceFile(file, 'new', [0, 0, 0]);
      expect(rename).toHaveBeenCalledTimes(3);
      expect(fs.readFileSync(file, 'utf8')).toBe('new');
      expect(names()).toEqual(['a.md']);
    },
  );

  it('gives up once the retries are used, with the old content and no temporary file', async () => {
    fs.writeFileSync(file, 'old');
    const rename = vi.spyOn(fsp, 'rename').mockRejectedValue(fsError('EBUSY'));
    await expect(replaceFile(file, 'new', [0, 0])).rejects.toMatchObject({
      code: 'EBUSY',
    });
    expect(rename).toHaveBeenCalledTimes(3);
    expect(fs.readFileSync(file, 'utf8')).toBe('old');
    expect(names()).toEqual(['a.md']);
  });

  it('does not retry any other failure', async () => {
    fs.writeFileSync(file, 'old');
    const rename = vi.spyOn(fsp, 'rename').mockRejectedValue(fsError('ENOSPC'));
    await expect(replaceFile(file, 'new', [0, 0])).rejects.toMatchObject({
      code: 'ENOSPC',
    });
    expect(rename).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync(file, 'utf8')).toBe('old');
    expect(names()).toEqual(['a.md']);
  });

  it('retries 5 times over about a second by default', async () => {
    const { RENAME_RETRY_DELAYS_MS } = await import('./replaceFile.js');
    expect(RENAME_RETRY_DELAYS_MS).toHaveLength(5);
    expect(RENAME_RETRY_DELAYS_MS.reduce((a, b) => a + b, 0)).toBe(1000);
  });

  it('owns its temporary file until the rename, and no longer after', async () => {
    fs.writeFileSync(file, 'old');
    const seen: [string, boolean][] = [];
    const rename = fsp.rename.bind(fsp);
    vi.spyOn(fsp, 'rename').mockImplementation((from, to) => {
      seen.push([String(from), isClaimedTemp(String(from))]);
      return rename(from, to);
    });
    await replaceFile(file, 'new');
    expect(seen.map(([, claimed]) => claimed)).toEqual([true]);
    expect(isClaimedTemp(seen[0][0])).toBe(false);
  });
});

describe('a write sweeps its folder (Decision 112)', () => {
  /** An orphaned temporary file in the test folder, two hours old. */
  function orphan(): string {
    const temp = path.join(dir, '.gone.md.jeeves-tmp-0123456789ab');
    fs.writeFileSync(temp, 'x');
    const at = (Date.now() - 2 * 60 * 60 * 1000) / 1000;
    fs.utimesSync(temp, at, at);
    return temp;
  }

  it('after an asynchronous write', async () => {
    const temp = orphan();
    await replaceFile(file, 'new');
    await waitFor(() => {
      expect(fs.existsSync(temp)).toBe(false);
    });
    expect(names()).toEqual(['a.md']);
  });

  it('after a synchronous write', async () => {
    const temp = orphan();
    replaceFileSync(file, 'new');
    await waitFor(() => {
      expect(fs.existsSync(temp)).toBe(false);
    });
    expect(names()).toEqual(['a.md']);
  });
});

describe('replaceFileSync', () => {
  it('replaces the content and leaves nothing but the file', () => {
    replaceFileSync(file, 'one');
    replaceFileSync(file, 'two');
    expect(fs.readFileSync(file, 'utf8')).toBe('two');
    expect(names()).toEqual(['a.md']);
  });

  it('flushes the temporary file to disk before the rename (Decision 107)', () => {
    const order: string[] = [];
    const fsync = fs.fsyncSync.bind(fs);
    vi.spyOn(fs, 'fsyncSync').mockImplementation((fd) => {
      order.push('sync');
      fsync(fd);
    });
    const rename = fs.renameSync.bind(fs);
    vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      order.push('rename');
      rename(from, to);
    });
    replaceFileSync(file, 'one');
    expect(order).toEqual(['sync', 'rename']);
  });

  it("creates the file's folder when it is missing", () => {
    const deep = path.join(dir, 'logs', 'deep', 'cursor.json');
    replaceFileSync(deep, '{}');
    expect(fs.readFileSync(deep, 'utf8')).toBe('{}');
  });

  it('uses the temporary name every watcher ignores', () => {
    const froms: string[] = [];
    const rename = fs.renameSync.bind(fs);
    vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      froms.push(path.basename(String(from)));
      rename(from, to);
    });
    replaceFileSync(file, 'one');
    expect(froms).toEqual([
      expect.stringMatching(/^\.a\.md\.jeeves-tmp-[0-9a-f]{12}$/),
    ]);
  });

  it('leaves the previous content when the rename fails, without trying again', () => {
    replaceFileSync(file, 'before');
    const rename = vi.spyOn(fs, 'renameSync').mockImplementation(() => {
      throw fsError('EPERM');
    });
    expect(() => {
      replaceFileSync(file, 'after');
    }).toThrow('EPERM');
    expect(rename).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync(file, 'utf8')).toBe('before');
    expect(names()).toEqual(['a.md']);
  });

  it('throws the write failure even when the cleanup fails too', () => {
    vi.spyOn(fs, 'renameSync').mockImplementation(() => {
      throw new Error('rename failed');
    });
    vi.spyOn(fs, 'rmSync').mockImplementation(() => {
      throw new Error('ENOTDIR: not a directory');
    });
    expect(() => {
      replaceFileSync(file, 'x');
    }).toThrow('rename failed');
  });

  // Windows keeps only the read-only bit of a mode.
  it.skipIf(process.platform === 'win32')("keeps the old file's mode", () => {
    fs.writeFileSync(file, 'old');
    fs.chmodSync(file, 0o600);
    replaceFileSync(file, 'new');
    expect(fs.statSync(file).mode & 0o7777).toBe(0o600);
  });
});
