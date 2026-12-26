/**
 * The session lock (Claude plugin spec §4.13): `<session_id>.lock`, created exclusively and holding its holder's token; a hook waits up to one second for it, breaks a lock older than 30 seconds as stale (one breaker at a time, through `<session_id>.lock.break`), and releases only its own. Creates, moves and removes files.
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

import { isFsError, whileBusy } from './fsErrors.js';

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
 * Removes a file, if it is there.
 *
 * @param path - The file.
 */
const remove = (path: string): Promise<void> =>
  whileBusy(() => rm(path, { force: true }));

/**
 * Removes a file this holder failed to finish, keeping quiet about a failure
 * so that the error that caused it is the one passed on; a file left behind
 * has no live holder to release it, and goes stale like any other.
 *
 * @param path - The file.
 */
const discard = (path: string): Promise<void> =>
  remove(path).catch(() => undefined);

/**
 * Creates a lock or break file, holding this holder's token, if none exists.
 * A file whose token could not be written, or whose handle failed to close,
 * is removed again, and the first error passed on.
 *
 * @param path - The lock or break file.
 * @param token - This holder's token.
 * @returns Whether this call created it.
 */
const tryCreate = async (path: string, token: string): Promise<boolean> => {
  let handle;
  try {
    handle = await whileBusy(() => open(path, 'wx'));
  } catch (error) {
    if (isFsError(error, 'EEXIST')) return false;
    throw error;
  }
  try {
    await handle.writeFile(token);
  } catch (error) {
    await handle.close().catch(() => undefined);
    await discard(path);
    throw error;
  }
  try {
    await handle.close();
  } catch (error) {
    await discard(path);
    throw error;
  }
  return true;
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
 * Removes a file when it is stale. It is moved aside under a name of its own
 * first, so that of several hooks only one removes it; if what it moved turns
 * out to be a fresh file another hook just made, it puts that back.
 *
 * @param path - The file.
 * @param staleMs - When it is stale.
 */
const removeIfStale = async (path: string, staleMs: number): Promise<void> => {
  const aside = `${path}.${randomUUID()}.stale`;
  try {
    const moved = await whileBusy(async () => {
      if (!(await isStale(path, staleMs))) return false;
      await rename(path, aside);
      return true;
    });
    if (!moved) return;
  } catch (error) {
    if (isFsError(error, 'ENOENT')) return;
    throw error;
  }
  try {
    if (await whileBusy(() => isStale(aside, staleMs))) return;
    await whileBusy(() => link(aside, path)).catch((error: unknown) => {
      if (!isFsError(error, 'EEXIST')) throw error;
    });
  } finally {
    await remove(aside);
  }
};

/**
 * Releases a lock (or break) file if it still holds this holder's token. A
 * second try reads the token again: the file may be another hook's by then.
 *
 * @param path - The file.
 * @param token - This holder's token.
 */
const release = async (path: string, token: string): Promise<void> => {
  try {
    await whileBusy(async () => {
      if ((await readFile(path, 'utf8')) === token)
        await rm(path, { force: true });
    });
  } catch (error) {
    if (!isFsError(error, 'ENOENT')) throw error;
  }
};

/**
 * Breaks the lock when it is stale. Breakers take turns through
 * `<lock>.break`, an exclusive file of its own, so only one at a time checks
 * the lock and removes it. Nothing else removes a lock but its holder (and
 * the catch-up hook's sweep, of one an hour old), and a holder never outlives
 * the stale age, since a hook holds it for a few file operations only (the
 * hooks' own Node takes longer to set up, and renews its lock, `ownNode.ts`); so the stale
 * lock the breaker removes is still the one it checked. A break file left by a
 * breaker that died is removed once it is stale, by {@link removeIfStale};
 * only then, with several hooks racing over it, can two breakers overlap. A
 * lock that doesn't look stale is left
 * without taking a turn; the check under the break file is the one that
 * counts.
 *
 * @param path - The lock file.
 * @param staleMs - When a lock is stale.
 * @returns Whether the lock is gone: broken, or already released.
 */
const breakIfStale = async (
  path: string,
  staleMs: number,
): Promise<boolean> => {
  try {
    if (!(await whileBusy(() => isStale(path, staleMs)))) return false;
  } catch (error) {
    if (isFsError(error, 'ENOENT')) return true;
    throw error;
  }
  const breaker = `${path}.break`;
  const token = randomUUID();
  if (!(await tryCreate(breaker, token))) {
    await removeIfStale(breaker, staleMs);
    return false;
  }
  try {
    return await whileBusy(async () => {
      if (!(await isStale(path, staleMs))) return false;
      await rm(path, { force: true });
      return true;
    });
  } catch (error) {
    if (isFsError(error, 'ENOENT')) return true;
    throw error;
  } finally {
    await release(breaker, token);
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
