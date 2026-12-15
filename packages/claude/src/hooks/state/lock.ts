/**
 * The session lock (Claude plugin spec §4.13): `<session_id>.lock`, created exclusively and holding its holder's token; a hook waits up to one second for it and breaks a lock older than 30 seconds as stale, and releases only its own. Creates, moves and removes files.
 *
 * @packageDocumentation
 */

import { randomUUID } from 'node:crypto';
import {
  link,
  mkdir,
  open,
  readFile,
  rename,
  rm,
  stat,
} from 'node:fs/promises';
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
 * Creates the lock file, holding this holder's token, if none exists.
 *
 * @param path - The lock file.
 * @param token - This holder's token.
 * @returns Whether this call created it.
 */
const tryCreate = async (path: string, token: string): Promise<boolean> => {
  try {
    const handle = await open(path, 'wx');
    try {
      await handle.writeFile(token);
    } finally {
      await handle.close();
    }
    return true;
  } catch (error) {
    if (isFsError(error, 'EEXIST')) return false;
    throw error;
  }
};

/**
 * Whether a file was last changed longer ago than `staleMs`.
 *
 * @param path - The file.
 * @param staleMs - When it is stale.
 * @returns Whether it is stale.
 */
const isStale = async (path: string, staleMs: number): Promise<boolean> =>
  Date.now() - (await stat(path)).mtimeMs > staleMs;

/**
 * Breaks the lock when it is stale. It is moved aside under a name of its
 * own first, so that of several waiters only one breaks it; if what it moved
 * turns out to be a fresh lock another waiter just took, it puts that back.
 *
 * @param path - The lock file.
 * @param staleMs - When a lock is stale.
 * @returns Whether the lock is gone: broken, or already released.
 */
const breakIfStale = async (
  path: string,
  staleMs: number,
): Promise<boolean> => {
  const aside = `${path}.${randomUUID()}.stale`;
  try {
    if (!(await isStale(path, staleMs))) return false;
    await rename(path, aside);
  } catch (error) {
    if (isFsError(error, 'ENOENT')) return true;
    throw error;
  }
  try {
    if (await isStale(aside, staleMs)) return true;
    await link(aside, path).catch((error: unknown) => {
      if (!isFsError(error, 'EEXIST')) throw error;
    });
    return false;
  } finally {
    await rm(aside, { force: true });
  }
};

/**
 * Releases the lock if it still holds this holder's token.
 *
 * @param path - The lock file.
 * @param token - This holder's token.
 */
const release = async (path: string, token: string): Promise<void> => {
  try {
    if ((await readFile(path, 'utf8')) === token)
      await rm(path, { force: true });
  } catch (error) {
    if (!isFsError(error, 'ENOENT')) throw error;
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
  const token = randomUUID();
  const deadline = Date.now() + waitMs;
  for (;;) {
    if (await tryCreate(path, token)) break;
    if (await breakIfStale(path, staleMs)) continue;
    if (Date.now() >= deadline) return { locked: false };
    await sleep(RETRY_MS);
  }
  try {
    return { locked: true, value: await fn() };
  } finally {
    await release(path, token);
  }
};
