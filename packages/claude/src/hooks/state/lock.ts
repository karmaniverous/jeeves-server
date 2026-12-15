/**
 * The session lock (Claude plugin spec §4.13): `<session_id>.lock`, created exclusively; a hook waits up to one second for it and removes a lock older than 30 seconds as stale. Creates and removes files.
 *
 * @packageDocumentation
 */

import { mkdir, open, rm, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/** How long a hook waits for the lock. */
export const LOCK_WAIT_MS = 1000;

/** A lock older than this is stale. */
export const STALE_LOCK_MS = 30_000;

/** How often a waiting hook tries again. */
const RETRY_MS = 25;

/** The lock's timings. */
export interface LockTimings {
  /** How long to wait; default {@link LOCK_WAIT_MS}. */
  waitMs?: number;
  /** When a lock is stale; default {@link STALE_LOCK_MS}. */
  staleMs?: number;
}

/** What {@link withLock} returns. */
export type Locked<T> = { locked: true; value: T } | { locked: false };

/**
 * Whether an error is a file system error with this code.
 *
 * @param error - The error.
 * @param code - `EEXIST`, `ENOENT`, …
 * @returns Whether it is.
 */
export const isFsError = (error: unknown, code: string): boolean =>
  error instanceof Error && 'code' in error && error.code === code;

/**
 * Creates the lock file if none exists.
 *
 * @param path - The lock file.
 * @returns Whether this call created it.
 */
const tryCreate = async (path: string): Promise<boolean> => {
  try {
    const handle = await open(path, 'wx');
    await handle.close();
    return true;
  } catch (error) {
    if (isFsError(error, 'EEXIST')) return false;
    throw error;
  }
};

/**
 * Removes the lock file when it is stale.
 *
 * @param path - The lock file.
 * @param staleMs - When a lock is stale.
 * @returns Whether it is gone: removed, or already released.
 */
const removeIfStale = async (
  path: string,
  staleMs: number,
): Promise<boolean> => {
  try {
    const { mtimeMs } = await stat(path);
    if (Date.now() - mtimeMs <= staleMs) return false;
    await rm(path, { force: true });
    return true;
  } catch (error) {
    if (isFsError(error, 'ENOENT')) return true;
    throw error;
  }
};

/**
 * Runs `fn` holding the lock, and releases it after, whatever `fn` does.
 *
 * @param path - The lock file; its folder is created.
 * @param fn - The work.
 * @param timings - How long to wait, and when a lock is stale.
 * @returns `fn`'s value, or `locked: false` when the lock wasn't taken in
 *   time.
 */
export const withLock = async <T>(
  path: string,
  fn: () => Promise<T>,
  { waitMs = LOCK_WAIT_MS, staleMs = STALE_LOCK_MS }: LockTimings = {},
): Promise<Locked<T>> => {
  await mkdir(dirname(path), { recursive: true });
  const deadline = Date.now() + waitMs;
  for (;;) {
    if (await tryCreate(path)) break;
    if (await removeIfStale(path, staleMs)) continue;
    if (Date.now() >= deadline) return { locked: false };
    await sleep(RETRY_MS);
  }
  try {
    return { locked: true, value: await fn() };
  } finally {
    await rm(path, { force: true });
  }
};
