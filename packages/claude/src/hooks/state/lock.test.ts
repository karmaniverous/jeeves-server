import { existsSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { isFsError, withLock } from './lock.js';

let dir: string;
let lock: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'jeeves-lock-'));
  lock = join(dir, 'state', 's.lock');
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** A lock file another hook holds, modified `ageMs` ago. */
const heldLock = async (ageMs: number, file = lock): Promise<void> => {
  await mkdir(join(dir, 'state'), { recursive: true });
  await writeFile(file, '');
  const at = new Date(Date.now() - ageMs);
  await utimes(file, at, at);
};

describe('withLock', () => {
  it('creates the folder, holds the lock while the work runs, and releases it', async () => {
    const result = await withLock(lock, () =>
      Promise.resolve(existsSync(lock)),
    );
    expect(result).toEqual({ locked: true, value: true });
    expect(existsSync(lock)).toBe(false);
  });

  it('releases the lock when the work throws', async () => {
    await expect(
      withLock(lock, () => Promise.reject(new Error('boom'))),
    ).rejects.toThrow('boom');
    expect(existsSync(lock)).toBe(false);
  });

  it('gives up when another hook holds a fresh lock', async () => {
    await heldLock(0);
    let ran = false;
    const started = Date.now();
    const result = await withLock(
      lock,
      () => {
        ran = true;
        return Promise.resolve();
      },
      { waitMs: 100 },
    );
    expect(result).toEqual({ locked: false });
    expect(ran).toBe(false);
    expect(Date.now() - started).toBeGreaterThanOrEqual(90);
    expect(existsSync(lock)).toBe(true);
  });

  it('takes a lock released while it waits', async () => {
    await heldLock(0);
    setTimeout(() => void rm(lock, { force: true }), 50);
    const result = await withLock(lock, () => Promise.resolve('ok'), {
      waitMs: 1000,
    });
    expect(result).toEqual({ locked: true, value: 'ok' });
  });

  it('removes a stale lock and takes it at once', async () => {
    await heldLock(31_000);
    const result = await withLock(lock, () => Promise.resolve('ok'), {
      waitMs: 0,
    });
    expect(result).toEqual({ locked: true, value: 'ok' });
  });

  it('keeps a lock younger than the stale age', async () => {
    await heldLock(1_000);
    const result = await withLock(lock, () => Promise.resolve('ok'), {
      waitMs: 0,
      staleMs: 5_000,
    });
    expect(result).toEqual({ locked: false });
  });

  it('runs one holder at a time', async () => {
    let inside = 0;
    let most = 0;
    const work = async (): Promise<void> => {
      inside++;
      most = Math.max(most, inside);
      await new Promise((resolve) => setTimeout(resolve, 10));
      inside--;
    };
    const results = await Promise.all(
      Array.from({ length: 5 }, () => withLock(lock, work)),
    );
    expect(results.every((r) => r.locked)).toBe(true);
    expect(most).toBe(1);
  });

  it('releases only its own lock, not one another holder took over', async () => {
    await withLock(lock, () => writeFile(lock, 'another holder'));
    expect(await readFile(lock, 'utf8')).toBe('another holder');
  });

  it('lets one waiter at a time in when several find a stale lock', async () => {
    await heldLock(31_000);
    let inside = 0;
    let most = 0;
    const work = async (): Promise<void> => {
      inside++;
      most = Math.max(most, inside);
      await new Promise((resolve) => setTimeout(resolve, 10));
      inside--;
    };
    const results = await Promise.all(
      Array.from({ length: 8 }, () => withLock(lock, work)),
    );
    expect(results.every((r) => r.locked)).toBe(true);
    expect(most).toBe(1);
    expect(await readdir(join(dir, 'state'))).toEqual([]);
  });

  it('leaves a stale lock alone while another hook is breaking it', async () => {
    await heldLock(31_000);
    await heldLock(0, `${lock}.break`);
    const result = await withLock(lock, () => Promise.resolve('ok'), {
      waitMs: 100,
    });
    expect(result).toEqual({ locked: false });
    expect(existsSync(lock)).toBe(true);
    expect(existsSync(`${lock}.break`)).toBe(true);
  });

  it('removes a break file left by a breaker that died, then breaks the lock', async () => {
    await heldLock(31_000);
    await heldLock(31_000, `${lock}.break`);
    const result = await withLock(lock, () => Promise.resolve('ok'), {
      waitMs: 1000,
    });
    expect(result).toEqual({ locked: true, value: 'ok' });
    expect(await readdir(join(dir, 'state'))).toEqual([]);
  });

  it('passes on an error other than an existing lock', async () => {
    await writeFile(join(dir, 'file'), '');
    await expect(
      withLock(join(dir, 'file', 's.lock'), () => Promise.resolve()),
    ).rejects.toThrow();
  });
});

describe('isFsError', () => {
  it('matches the code of a file system error only', () => {
    const error = Object.assign(new Error('x'), { code: 'ENOENT' });
    expect(isFsError(error, 'ENOENT')).toBe(true);
    expect(isFsError(error, 'EEXIST')).toBe(false);
    expect(isFsError(new Error('x'), 'ENOENT')).toBe(false);
    expect(isFsError({ code: 'ENOENT' }, 'ENOENT')).toBe(false);
  });
});
