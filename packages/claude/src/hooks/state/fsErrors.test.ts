import { describe, expect, it, vi } from 'vitest';

import { isFsError, whileBusy } from './fsErrors.js';

const fsError = (code: string): Error =>
  Object.assign(new Error(code), { code });

describe('isFsError', () => {
  it('matches the code of a file system error only', () => {
    const error = Object.assign(new Error('x'), { code: 'ENOENT' });
    expect(isFsError(error, 'ENOENT')).toBe(true);
    expect(isFsError(error, 'EEXIST')).toBe(false);
    expect(isFsError(new Error('x'), 'ENOENT')).toBe(false);
    expect(isFsError({ code: 'ENOENT' }, 'ENOENT')).toBe(false);
  });
});

describe('whileBusy', () => {
  it.each(['EPERM', 'EACCES', 'EBUSY'])(
    'tries again after %s',
    async (code) => {
      const action = vi
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(fsError(code))
        .mockRejectedValueOnce(fsError(code))
        .mockResolvedValue('done');
      expect(await whileBusy(action)).toBe('done');
    },
  );

  it('passes another error on at once', async () => {
    const action = vi.fn(() => Promise.reject(fsError('ENOENT')));
    await expect(whileBusy(action)).rejects.toThrow('ENOENT');
    expect(action).toHaveBeenCalledOnce();
  });

  it('gives up when the file stays busy', async () => {
    await expect(
      whileBusy(() => Promise.reject(fsError('EPERM'))),
    ).rejects.toThrow('EPERM');
  });
});
