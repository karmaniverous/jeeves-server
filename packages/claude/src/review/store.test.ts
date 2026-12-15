import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { statePaths } from '../hooks/state/paths.js';
import { recordReview } from './state.js';
import {
  readReviewState,
  SWEEP_AFTER_MS,
  sweepReviewStates,
  updateReviewState,
} from './store.js';

const NOW = '2026-12-15T10:00:00.000Z';
let folder: string;

beforeEach(async () => {
  folder = join(await mkdtemp(join(tmpdir(), 'jeeves-review-')), 'state');
});

afterEach(async () => {
  await rm(join(folder, '..'), { recursive: true, force: true });
});

describe('updateReviewState', () => {
  it('creates the state, applies the change and writes it', async () => {
    const paths = statePaths(folder, 's1');
    const written = await updateReviewState(paths, 's1', recordReview, NOW);
    expect(written).toMatchObject({
      sessionId: 's1',
      reviewedAt: 1,
      updatedAt: NOW,
    });
    expect(await readReviewState(paths.file)).toEqual(written);
  });

  it('writes nothing for no change', async () => {
    const paths = statePaths(folder, 's1');
    expect(await updateReviewState(paths, 's1', () => null, NOW)).toBeNull();
    expect(await readReviewState(paths.file)).toBeNull();
  });

  it('gives up when another hook holds the lock', async () => {
    const paths = statePaths(folder, 's1');
    await mkdir(folder, { recursive: true });
    await writeFile(paths.lock, 'another holder');
    expect(
      await updateReviewState(paths, 's1', recordReview, NOW, { waitMs: 20 }),
    ).toBeNull();
    expect(await readReviewState(paths.file)).toBeNull();
  });

  it('passes on a read error other than a missing file', async () => {
    const paths = statePaths(folder, 's1');
    await mkdir(paths.file, { recursive: true });
    await expect(readReviewState(paths.file)).rejects.toThrow(/EISDIR/);
  });

  it('refuses a state file of another shape', async () => {
    const paths = statePaths(folder, 's1');
    await mkdir(folder, { recursive: true });
    await writeFile(paths.file, '{"v":2}');
    await expect(readReviewState(paths.file)).rejects.toThrow();
  });
});

describe('sweepReviewStates', () => {
  const old = new Date(Date.parse(NOW) - SWEEP_AFTER_MS - 1000);

  it('removes state files untouched for 30 days and keeps the rest', async () => {
    await mkdir(folder, { recursive: true });
    for (const name of ['old.json', 'old.lock', 'new.json', 'notes.txt'])
      await writeFile(join(folder, name), '{}');
    for (const name of ['old.json', 'old.lock', 'notes.txt'])
      await utimes(join(folder, name), old, old);
    expect(await sweepReviewStates(folder, Date.parse(NOW))).toBe(2);
    expect((await readdir(folder)).sort()).toEqual(['new.json', 'notes.txt']);
  });

  it('passes on a folder it cannot list', async () => {
    await mkdir(join(folder, '..'), { recursive: true });
    await writeFile(folder, 'not a folder');
    await expect(sweepReviewStates(folder, Date.parse(NOW))).rejects.toThrow(
      /ENOTDIR/,
    );
  });

  it('does nothing without a folder', async () => {
    expect(await sweepReviewStates(folder, Date.parse(NOW))).toBe(0);
  });
});
