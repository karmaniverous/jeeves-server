import type * as FsPromises from 'node:fs/promises';

import { afterEach, describe, expect, it, vi } from 'vitest';

const fsError = (code: string): Error =>
  Object.assign(new Error(code), { code });

const fs = vi.hoisted(() => ({
  open: vi.fn(),
  stat: vi.fn(),
  rename: vi.fn(),
  link: vi.fn(),
}));

vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof FsPromises>()),
  open: fs.open,
  stat: fs.stat,
  rename: fs.rename,
  link: fs.link,
  mkdir: vi.fn(() => Promise.resolve(undefined)),
  rm: vi.fn(() => Promise.resolve()),
}));

const { withLock } = await import('./lock.js');

afterEach(() => {
  fs.open.mockReset();
  fs.stat.mockReset();
  fs.rename.mockReset();
  fs.link.mockReset();
});

describe('withLock, when the file system fails', () => {
  it('passes on an error creating the lock other than an existing one', async () => {
    fs.open.mockRejectedValue(fsError('EACCES'));
    await expect(
      withLock('/s/x.lock', () => Promise.resolve()),
    ).rejects.toThrow('EACCES');
  });

  it('tries again at once when the lock is released between its tries', async () => {
    fs.open.mockRejectedValueOnce(fsError('EEXIST')).mockResolvedValue({
      writeFile: () => Promise.resolve(),
      close: () => Promise.resolve(),
    });
    fs.stat.mockRejectedValue(fsError('ENOENT'));
    expect(
      await withLock('/s/x.lock', () => Promise.resolve('ok'), { waitMs: 0 }),
    ).toEqual({ locked: true, value: 'ok' });
  });

  it("passes on an error reading the lock's age", async () => {
    fs.open.mockRejectedValue(fsError('EEXIST'));
    fs.stat.mockRejectedValue(fsError('EIO'));
    await expect(
      withLock('/s/x.lock', () => Promise.resolve()),
    ).rejects.toThrow('EIO');
  });

  it('puts back a fresh lock that another waiter took while it broke a stale one', async () => {
    fs.open.mockRejectedValue(fsError('EEXIST'));
    fs.stat
      .mockResolvedValueOnce({ mtimeMs: 0 })
      .mockResolvedValueOnce({ mtimeMs: Date.now() });
    fs.rename.mockResolvedValue(undefined);
    fs.link.mockResolvedValue(undefined);
    expect(
      await withLock('/s/x.lock', () => Promise.resolve(), { waitMs: 0 }),
    ).toEqual({ locked: false });
    expect(fs.rename).toHaveBeenCalledWith(
      '/s/x.lock',
      expect.stringMatching(/^\/s\/x\.lock\..+\.stale$/),
    );
    expect(fs.link.mock.calls[0]?.[1]).toBe('/s/x.lock');
  });

  it('leaves a lock in place when a newer one took its place meanwhile', async () => {
    fs.open.mockRejectedValue(fsError('EEXIST'));
    fs.stat
      .mockResolvedValueOnce({ mtimeMs: 0 })
      .mockResolvedValueOnce({ mtimeMs: Date.now() });
    fs.rename.mockResolvedValue(undefined);
    fs.link.mockRejectedValue(fsError('EEXIST'));
    expect(
      await withLock('/s/x.lock', () => Promise.resolve(), { waitMs: 0 }),
    ).toEqual({ locked: false });
  });

  it('passes on an error putting a lock back', async () => {
    fs.open.mockRejectedValue(fsError('EEXIST'));
    fs.stat
      .mockResolvedValueOnce({ mtimeMs: 0 })
      .mockResolvedValueOnce({ mtimeMs: Date.now() });
    fs.rename.mockResolvedValue(undefined);
    fs.link.mockRejectedValue(fsError('EIO'));
    await expect(
      withLock('/s/x.lock', () => Promise.resolve(), { waitMs: 0 }),
    ).rejects.toThrow('EIO');
  });
});
