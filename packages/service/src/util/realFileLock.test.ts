// @vitest-environment node
/**
 * The write path's lock (Decisions 104, 112): the work gets the file's real path; a write through a linked folder and a write to the real file exclude each other, as does a lock on the path as spelt; a real path that changed while the lock was awaited is locked again, and one that keeps changing is a conflict with nothing run.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ResolvedScope from '../auth/resolvedScope.js';

/** What the real-path lookup answers instead of the file system, when set. */
const fake = vi.hoisted(() => ({ reals: null as string[] | null }));
vi.mock('../auth/resolvedScope.js', async (importOriginal) => {
  const real = await importOriginal<typeof ResolvedScope>();
  return {
    ...real,
    realPathOfNearest: (fsPath: string) =>
      fake.reals
        ? (fake.reals.shift() ?? fsPath)
        : real.realPathOfNearest(fsPath),
  };
});

const { withFileLock } = await import('./lockManager.js');
const { withRealFileLock } = await import('./realFileLock.js');

let dir: string;
let realFile: string;
let linkedFile: string;

beforeEach(() => {
  fake.reals = null;
  dir = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'real-lock-')),
  );
  fs.mkdirSync(path.join(dir, 'real'));
  realFile = path.join(dir, 'real', 'a.md');
  fs.writeFileSync(realFile, 'x');
  fs.symlinkSync(
    path.join(dir, 'real'),
    path.join(dir, 'link'),
    process.platform === 'win32' ? 'junction' : 'dir',
  );
  linkedFile = path.join(dir, 'link', 'a.md');
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** A lock held until `release` is called, with whether it has started. */
function hold(lock: (fn: () => Promise<void>) => Promise<void>) {
  let release: () => void = () => undefined;
  const state = { started: false };
  const held = lock(() => {
    state.started = true;
    return new Promise<void>((resolve) => {
      release = resolve;
    });
  });
  return {
    state,
    done: async () => {
      release();
      await held;
    },
  };
}

/** Let every pending lock that can start, start. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('withRealFileLock', () => {
  it('gives the work the real path and returns its result', async () => {
    expect(
      await withRealFileLock(linkedFile, (real) => Promise.resolve(real)),
    ).toBe(realFile);
    expect(
      await withRealFileLock(realFile, (real) => Promise.resolve(real)),
    ).toBe(realFile);
  });

  it('makes a write through a link wait for a write to its target', async () => {
    const first = hold((fn) => withRealFileLock(realFile, fn));
    const second = hold((fn) => withRealFileLock(linkedFile, fn));
    await settle();
    expect([first.state.started, second.state.started]).toEqual([true, false]);
    await first.done();
    await settle();
    expect(second.state.started).toBe(true);
    await second.done();
  });

  it('waits for a lock on the path as spelt', async () => {
    const first = hold((fn) => withFileLock(linkedFile, fn));
    const second = hold((fn) => withRealFileLock(linkedFile, fn));
    await settle();
    expect(second.state.started).toBe(false);
    await first.done();
    await settle();
    expect(second.state.started).toBe(true);
    await second.done();
  });

  it('lets writes to different files run side by side', async () => {
    const other = path.join(dir, 'real', 'b.md');
    const first = hold((fn) => withRealFileLock(realFile, fn));
    const second = hold((fn) => withRealFileLock(other, fn));
    await settle();
    expect([first.state.started, second.state.started]).toEqual([true, true]);
    await first.done();
    await second.done();
  });

  it('locks again when the real path changed while it waited', async () => {
    const moved = path.join(dir, 'moved', 'a.md');
    // Before the lock, under it (changed), then before and under the second.
    fake.reals = [realFile, moved, moved, moved];
    expect(
      await withRealFileLock(linkedFile, (real) => Promise.resolve(real)),
    ).toBe(moved);
  });

  it('answers a conflict, running nothing, when the real path keeps changing', async () => {
    fake.reals = ['a', 'b', 'c', 'd', 'e', 'f'].map((n) => path.join(dir, n));
    const work = vi.fn(() => Promise.resolve());
    await expect(withRealFileLock(linkedFile, work)).rejects.toMatchObject({
      code: 'SERVER_CONFLICT',
    });
    expect(work).not.toHaveBeenCalled();
  });
});
