import type * as FsPromises from 'node:fs/promises';

import { afterEach, describe, expect, it, vi } from 'vitest';

const fsError = (code: string): Error =>
  Object.assign(new Error(code), { code });

const fs = vi.hoisted(() => ({
  open: vi.fn(),
  stat: vi.fn(),
  rename: vi.fn(),
  link: vi.fn(),
  rm: vi.fn(),
}));

vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof FsPromises>()),
  open: fs.open,
  stat: fs.stat,
  rename: fs.rename,
  link: fs.link,
  mkdir: vi.fn(() => Promise.resolve(undefined)),
  rm: fs.rm,
}));

const { withLock } = await import('./lock.js');

const LOCK = '/s/x.lock';
const BREAK = '/s/x.lock.break';

/** A file handle whose write succeeds. */
const handle = () => ({
  writeFile: () => Promise.resolve(),
  close: () => Promise.resolve(),
});

/** `open` failing with `EEXIST` for the files named, and succeeding otherwise. */
const existing = (...paths: string[]) =>
  fs.open.mockImplementation((path: string) =>
    paths.includes(path)
      ? Promise.reject(fsError('EEXIST'))
      : Promise.resolve(handle()),
  );

afterEach(() => {
  for (const fn of Object.values(fs)) fn.mockReset();
});

describe('withLock, when the file system fails', () => {
  it('passes on an error creating the lock other than an existing one', async () => {
    fs.open.mockRejectedValue(fsError('EACCES'));
    await expect(withLock(LOCK, () => Promise.resolve())).rejects.toThrow(
      'EACCES',
    );
  });

  it('removes a lock it created but could not write its token to', async () => {
    fs.open.mockResolvedValue({
      writeFile: () => Promise.reject(fsError('EIO')),
      close: () => Promise.resolve(),
    });
    await expect(withLock(LOCK, () => Promise.resolve())).rejects.toThrow(
      'EIO',
    );
    expect(fs.rm).toHaveBeenCalledWith(LOCK, { force: true });
  });

  it('tries again at once when the lock is released between its tries', async () => {
    fs.open
      .mockRejectedValueOnce(fsError('EEXIST'))
      .mockResolvedValue(handle());
    fs.stat.mockRejectedValue(fsError('ENOENT'));
    expect(
      await withLock(LOCK, () => Promise.resolve('ok'), { waitMs: 0 }),
    ).toEqual({ locked: true, value: 'ok' });
  });

  it("passes on an error reading the lock's age, and gives up its turn to break", async () => {
    existing(LOCK);
    fs.stat.mockRejectedValue(fsError('EIO'));
    await expect(withLock(LOCK, () => Promise.resolve())).rejects.toThrow(
      'EIO',
    );
    expect(fs.open).toHaveBeenCalledWith(BREAK, 'wx');
  });

  it('gives up its turn when the break file is gone meanwhile', async () => {
    existing(LOCK, BREAK);
    fs.stat.mockRejectedValue(fsError('ENOENT'));
    expect(
      await withLock(LOCK, () => Promise.resolve(), { waitMs: 0 }),
    ).toEqual({ locked: false });
    expect(fs.rename).not.toHaveBeenCalled();
  });

  it("passes on an error reading the break file's age", async () => {
    existing(LOCK, BREAK);
    fs.stat.mockRejectedValue(fsError('EIO'));
    await expect(
      withLock(LOCK, () => Promise.resolve(), { waitMs: 0 }),
    ).rejects.toThrow('EIO');
    expect(fs.rename).not.toHaveBeenCalled();
  });

  it('puts back a fresh break file another hook made while it removed a stale one', async () => {
    existing(LOCK, BREAK);
    fs.stat
      .mockResolvedValueOnce({ mtimeMs: 0 })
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
      .mockResolvedValueOnce({ mtimeMs: 0 })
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
      .mockResolvedValueOnce({ mtimeMs: 0 })
      .mockResolvedValueOnce({ mtimeMs: Date.now() });
    fs.rename.mockResolvedValue(undefined);
    fs.link.mockRejectedValue(fsError('EIO'));
    await expect(
      withLock(LOCK, () => Promise.resolve(), { waitMs: 0 }),
    ).rejects.toThrow('EIO');
  });
});
