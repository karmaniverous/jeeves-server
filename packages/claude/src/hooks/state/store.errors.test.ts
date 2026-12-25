import type * as FsPromises from 'node:fs/promises';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fsError = (code: string): Error =>
  Object.assign(new Error(code), { code });

const fs = vi.hoisted(() => ({ rename: vi.fn(), readFile: vi.fn() }));

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof FsPromises>();
  fs.rename.mockImplementation(real.rename);
  fs.readFile.mockImplementation(real.readFile);
  return { ...real, ...fs };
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
  it('tries the rename again', async () => {
    fs.rename.mockRejectedValueOnce(fsError('EPERM'));
    await writeState(join(dir, 's.json'), state);
    expect(await readState(join(dir, 's.json'))).toEqual(state);
  });

  it('reads it again', async () => {
    await writeState(join(dir, 's.json'), state);
    fs.readFile.mockRejectedValueOnce(fsError('EPERM'));
    expect(await readState(join(dir, 's.json'))).toEqual(state);
  });

  it('gives up when it stays busy, leaving no temporary file', async () => {
    fs.rename.mockRejectedValue(fsError('EBUSY'));
    await expect(writeState(join(dir, 's.json'), state)).rejects.toThrow(
      'EBUSY',
    );
    expect(await readdir(dir)).toEqual([]);
  });
});
