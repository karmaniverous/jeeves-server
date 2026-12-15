import type * as FsPromises from 'node:fs/promises';

import { afterEach, describe, expect, it, vi } from 'vitest';

const fsError = (code: string): Error =>
  Object.assign(new Error(code), { code });

const fs = vi.hoisted(() => ({
  open: vi.fn(),
  stat: vi.fn(),
}));

vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof FsPromises>()),
  open: fs.open,
  stat: fs.stat,
  mkdir: vi.fn(() => Promise.resolve(undefined)),
  rm: vi.fn(() => Promise.resolve()),
}));

const { withLock } = await import('./lock.js');

afterEach(() => {
  fs.open.mockReset();
  fs.stat.mockReset();
});

describe('withLock, when the file system fails', () => {
  it('passes on an error creating the lock other than an existing one', async () => {
    fs.open.mockRejectedValue(fsError('EACCES'));
    await expect(
      withLock('/s/x.lock', () => Promise.resolve()),
    ).rejects.toThrow('EACCES');
  });

  it('tries again at once when the lock is released between its tries', async () => {
    fs.open
      .mockRejectedValueOnce(fsError('EEXIST'))
      .mockResolvedValue({ close: () => Promise.resolve() });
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
});
