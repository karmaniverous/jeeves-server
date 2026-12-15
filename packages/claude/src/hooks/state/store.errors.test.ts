import type * as FsPromises from 'node:fs/promises';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fsError = (code: string): Error =>
  Object.assign(new Error(code), { code });

const fs = vi.hoisted(() => ({ rename: vi.fn() }));

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof FsPromises>();
  fs.rename.mockImplementation(real.rename);
  return { ...real, rename: fs.rename };
});

const { newState, readState, writeState } = await import('./store.js');

const state = newState(
  { sessionId: 's', cwd: '/w', decideShare: () => false },
  '2026-12-15T01:00:00.000Z',
);

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'jeeves-store-busy-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('writeState, when the state file is busy', () => {
  it.each(['EPERM', 'EACCES', 'EBUSY'])(
    'tries the rename again after %s',
    async (code) => {
      fs.rename.mockRejectedValueOnce(fsError(code));
      await writeState(join(dir, 's.json'), state);
      expect(await readState(join(dir, 's.json'))).toEqual(state);
    },
  );

  it('gives up after three tries, leaving no temporary file', async () => {
    fs.rename
      .mockRejectedValueOnce(fsError('EBUSY'))
      .mockRejectedValueOnce(fsError('EBUSY'))
      .mockRejectedValueOnce(fsError('EBUSY'));
    await expect(writeState(join(dir, 's.json'), state)).rejects.toThrow(
      'EBUSY',
    );
    expect(await readdir(dir)).toEqual([]);
  });
});
