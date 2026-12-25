import type * as FsPromises from 'node:fs/promises';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fsError = (code: string): Error =>
  Object.assign(new Error(code), { code });

const fs = vi.hoisted(() => ({
  open: vi.fn(),
  stat: vi.fn(),
  rename: vi.fn(),
  link: vi.fn(),
  rm: vi.fn(),
  readFile: vi.fn(),
}));

vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof FsPromises>()),
  open: fs.open,
  stat: fs.stat,
  rename: fs.rename,
  link: fs.link,
  mkdir: vi.fn(() => Promise.resolve(undefined)),
  rm: fs.rm,
  readFile: fs.readFile,
}));

const { withLock } = await import('./lock.js');

const LOCK = '/s/x.lock';
const BREAK = '/s/x.lock.break';

/** The tokens written, by file. */
const written = new Map<string, string>();

/** A handle on `path` whose write succeeds and is read back by `readFile`. */
const handle = (path: string) => ({
  writeFile: (token: string) => {
    written.set(path, token);
    return Promise.resolve();
  },
  close: () => Promise.resolve(),
});

/** A stale file's age. */
const STALE = { mtimeMs: 0 };

/** `open` failing with `EEXIST` for the files named, and succeeding otherwise. */
const existing = (...paths: string[]) =>
  fs.open.mockImplementation((path: string) =>
    paths.includes(path)
      ? Promise.reject(fsError('EEXIST'))
      : Promise.resolve(handle(path)),
  );

beforeEach(() => {
  fs.readFile.mockImplementation((path: string) =>
    written.has(path)
      ? Promise.resolve(written.get(path))
      : Promise.reject(fsError('ENOENT')),
  );
});

afterEach(() => {
  for (const fn of Object.values(fs)) fn.mockReset();
  written.clear();
});

describe('withLock, when the file system fails', () => {
  it('passes on an error creating the lock other than an existing one', async () => {
    fs.open.mockRejectedValue(fsError('EACCES'));
    await expect(withLock(LOCK, () => Promise.resolve())).rejects.toThrow(
      'EACCES',
    );
  });

  it.each([
    ['its write fails', fsError('EIO'), null, 'EIO'],
    ['its write and close fail', fsError('EIO'), fsError('EBADF'), 'EIO'],
    ['its close fails', null, fsError('EBADF'), 'EBADF'],
  ])(
    'removes a lock it created when %s, and passes the first error on',
    async (_, writeError, closeError, thrown) => {
      const calls: string[] = [];
      fs.open.mockResolvedValue({
        writeFile: () =>
          writeError ? Promise.reject(writeError) : Promise.resolve(),
        close: () => {
          calls.push('close');
          return closeError ? Promise.reject(closeError) : Promise.resolve();
        },
      });
      fs.rm.mockImplementation((path: string) => {
        calls.push(`rm ${path}`);
        return Promise.reject(fsError('EIO'));
      });
      await expect(withLock(LOCK, () => Promise.resolve())).rejects.toThrow(
        thrown,
      );
      expect(calls).toEqual(['close', `rm ${LOCK}`]);
    },
  );

  it('waits out a lock that another hook is removing (EPERM on Windows)', async () => {
    fs.open
      .mockRejectedValueOnce(fsError('EPERM'))
      .mockImplementation((path: string) => Promise.resolve(handle(path)));
    fs.rm.mockRejectedValueOnce(fsError('EPERM')).mockResolvedValue(undefined);
    expect(await withLock(LOCK, () => Promise.resolve('ok'))).toEqual({
      locked: true,
      value: 'ok',
    });
    expect(fs.rm).toHaveBeenCalledTimes(2);
  });

  it.each(['stat', 'readFile', 'rename', 'link', 'rm'] as const)(
    'waits out a busy %s while breaking a stale lock',
    async (call) => {
      existing(LOCK, BREAK);
      // What was moved aside is busy at first, and turns out to be fresh, so it is put back.
      let looks = 0;
      fs.stat.mockImplementation((path: string) => {
        if (!path.endsWith('.stale')) return Promise.resolve(STALE);
        return looks++ === 0
          ? Promise.reject(fsError('EPERM'))
          : Promise.resolve({ mtimeMs: Date.now() });
      });
      fs.rename.mockImplementation(() => {
        // The break file is gone, and the lock with it once broken.
        existing();
        return Promise.resolve();
      });
      fs.link.mockResolvedValue(undefined);
      fs[call].mockRejectedValueOnce(fsError('EPERM'));
      expect(await withLock(LOCK, () => Promise.resolve('ok'))).toEqual({
        locked: true,
        value: 'ok',
      });
      expect(fs.link).toHaveBeenCalled();
    },
  );

  it('never removes a lock another hook took while its own removal was busy', async () => {
    fs.open.mockImplementation((path: string) => Promise.resolve(handle(path)));
    fs.rm.mockImplementationOnce(() => {
      written.set(LOCK, 'another holder');
      return Promise.reject(fsError('EPERM'));
    });
    await withLock(LOCK, () => Promise.resolve());
    expect(fs.rm).toHaveBeenCalledOnce();
  });

  it('never breaks a lock that turned fresh while its removal was busy', async () => {
    existing(LOCK);
    fs.stat
      .mockResolvedValueOnce(STALE)
      .mockResolvedValueOnce(STALE)
      .mockResolvedValue({ mtimeMs: Date.now() });
    fs.rm.mockRejectedValueOnce(fsError('EPERM'));
    expect(
      await withLock(LOCK, () => Promise.resolve(), { waitMs: 0 }),
    ).toEqual({ locked: false });
    expect(fs.rm.mock.calls.map(([path]) => path as string)).toEqual([
      LOCK,
      BREAK,
    ]);
  });

  it('tries again at once when the lock is released between its tries', async () => {
    fs.open
      .mockRejectedValueOnce(fsError('EEXIST'))
      .mockImplementation((path: string) => Promise.resolve(handle(path)));
    fs.stat.mockRejectedValue(fsError('ENOENT'));
    expect(
      await withLock(LOCK, () => Promise.resolve('ok'), { waitMs: 0 }),
    ).toEqual({ locked: true, value: 'ok' });
    expect(fs.open).not.toHaveBeenCalledWith(BREAK, 'wx');
  });

  it('takes no turn to break a lock that looks fresh', async () => {
    existing(LOCK);
    fs.stat.mockResolvedValue({ mtimeMs: Date.now() });
    expect(
      await withLock(LOCK, () => Promise.resolve(), { waitMs: 0 }),
    ).toEqual({ locked: false });
    expect(fs.open).not.toHaveBeenCalledWith(BREAK, 'wx');
  });

  it("passes on an error reading the lock's age before taking a turn", async () => {
    existing(LOCK);
    fs.stat.mockRejectedValue(fsError('EIO'));
    await expect(withLock(LOCK, () => Promise.resolve())).rejects.toThrow(
      'EIO',
    );
    expect(fs.open).not.toHaveBeenCalledWith(BREAK, 'wx');
  });

  it("passes on an error reading the lock's age in its turn, and gives the turn up", async () => {
    existing(LOCK);
    fs.stat.mockResolvedValueOnce(STALE).mockRejectedValue(fsError('EIO'));
    await expect(withLock(LOCK, () => Promise.resolve())).rejects.toThrow(
      'EIO',
    );
    expect(fs.open).toHaveBeenCalledWith(BREAK, 'wx');
    expect(fs.rm).toHaveBeenCalledWith(BREAK, { force: true });
  });

  it('leaves a lock that turned fresh before its turn', async () => {
    existing(LOCK);
    fs.stat
      .mockResolvedValueOnce(STALE)
      .mockResolvedValue({ mtimeMs: Date.now() });
    expect(
      await withLock(LOCK, () => Promise.resolve(), { waitMs: 0 }),
    ).toEqual({ locked: false });
    expect(fs.rm).not.toHaveBeenCalledWith(LOCK, { force: true });
    expect(fs.rm).toHaveBeenCalledWith(BREAK, { force: true });
  });

  it('takes the lock when it is released during its turn', async () => {
    fs.open
      .mockRejectedValueOnce(fsError('EEXIST'))
      .mockImplementation((path: string) => Promise.resolve(handle(path)));
    fs.stat.mockResolvedValueOnce(STALE).mockRejectedValue(fsError('ENOENT'));
    expect(
      await withLock(LOCK, () => Promise.resolve('ok'), { waitMs: 0 }),
    ).toEqual({ locked: true, value: 'ok' });
    expect(fs.rm).toHaveBeenCalledWith(BREAK, { force: true });
  });

  it('gives up its turn when the break file is gone meanwhile', async () => {
    existing(LOCK, BREAK);
    fs.stat.mockResolvedValueOnce(STALE).mockRejectedValue(fsError('ENOENT'));
    expect(
      await withLock(LOCK, () => Promise.resolve(), { waitMs: 0 }),
    ).toEqual({ locked: false });
    expect(fs.rename).not.toHaveBeenCalled();
  });

  it("passes on an error reading the break file's age", async () => {
    existing(LOCK, BREAK);
    fs.stat.mockResolvedValueOnce(STALE).mockRejectedValue(fsError('EIO'));
    await expect(
      withLock(LOCK, () => Promise.resolve(), { waitMs: 0 }),
    ).rejects.toThrow('EIO');
    expect(fs.rename).not.toHaveBeenCalled();
  });

  it('puts back a fresh break file another hook made while it removed a stale one', async () => {
    existing(LOCK, BREAK);
    fs.stat
      .mockResolvedValueOnce(STALE)
      .mockResolvedValueOnce(STALE)
      .mockResolvedValueOnce({ mtimeMs: Date.now() });
    fs.rename.mockResolvedValue(undefined);
    fs.link.mockResolvedValue(undefined);
    expect(
      await withLock(LOCK, () => Promise.resolve(), { waitMs: 0 }),
    ).toEqual({ locked: false });
    expect(fs.rename).toHaveBeenCalledWith(
      BREAK,
      expect.stringMatching(/^\/s\/x\.lock\.break\..+\.stale$/),
    );
    expect(fs.link.mock.calls[0]?.[1]).toBe(BREAK);
  });

  it('leaves a break file in place when a newer one took its place meanwhile', async () => {
    existing(LOCK, BREAK);
    fs.stat
      .mockResolvedValueOnce(STALE)
      .mockResolvedValueOnce(STALE)
      .mockResolvedValueOnce({ mtimeMs: Date.now() });
    fs.rename.mockResolvedValue(undefined);
    fs.link.mockRejectedValue(fsError('EEXIST'));
    expect(
      await withLock(LOCK, () => Promise.resolve(), { waitMs: 0 }),
    ).toEqual({ locked: false });
  });

  it('passes on an error putting a break file back', async () => {
    existing(LOCK, BREAK);
    fs.stat
      .mockResolvedValueOnce(STALE)
      .mockResolvedValueOnce(STALE)
      .mockResolvedValueOnce({ mtimeMs: Date.now() });
    fs.rename.mockResolvedValue(undefined);
    fs.link.mockRejectedValue(fsError('EIO'));
    await expect(
      withLock(LOCK, () => Promise.resolve(), { waitMs: 0 }),
    ).rejects.toThrow('EIO');
  });
});
