/**
 * The hooks' own Node, for a cloud session whose `node` is too old for them (server Decision 234): one copy under the user's cache folder, shared by every Jeeves plugin, so that the environment's `node` stays as it is. Runs on an old Node: Node built-ins only. Writes under the cache folder.
 *
 * @packageDocumentation
 */

import { constants } from 'node:fs';
import { access, readFile, stat, utimes, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import {
  fetchNode,
  OWN_NODE_SOURCES,
  OWN_NODE_VERSION,
  type OwnNodeSources,
} from './nodeSource.js';
import type { HookEnv } from './settings.js';
import { withLock } from './state/lock.js';

/**
 * How long a hook waits for another one that is setting the Node up: longer
 * than that takes at worst, and within the hooks' 60 seconds in `hooks.json`.
 */
export const WAIT_MS = 45_000;

/**
 * The hook that sets the Node up renews its lock this often, so that a lock
 * left by one that was stopped is soon known as stale.
 */
const RENEW_MS = 2000;
const STALE_MS = 5 * RENEW_MS;

/**
 * How long a failure stands. The hooks of a session's start run at once: the
 * first says why it failed, and the others don't each try again.
 */
export const FAILURE_STANDS_MS = 60_000;

/**
 * Where the hooks' own Node is, once set up.
 *
 * @param home - The user's home folder.
 * @returns Its path.
 */
export const ownNodePath = (home: string): string =>
  join(home, '.cache', 'jeeves', `node-v${OWN_NODE_VERSION}`, 'bin', 'node');

/**
 * Whether a file is there and may be run.
 *
 * @param path - The file.
 * @returns Whether it is.
 */
export const isRunnable = (path: string): Promise<boolean> =>
  access(path, constants.X_OK).then(
    () => true,
    () => false,
  );

/**
 * Why another hook's try just failed.
 *
 * @param file - The file it wrote the reason to.
 * @returns The reason, or `null` when none stands.
 */
const standingFailure = async (file: string): Promise<string | null> => {
  try {
    const { mtimeMs } = await stat(file);
    return Date.now() - mtimeMs < FAILURE_STANDS_MS
      ? await readFile(file, 'utf8')
      : null;
  } catch {
    return null;
  }
};

/**
 * Does something while renewing the lock it is done under.
 *
 * @param lock - The lock file.
 * @param action - What to do.
 * @returns What it returns.
 */
const renewing = async <T>(
  lock: string,
  action: () => Promise<T>,
): Promise<T> => {
  const timer = setInterval(() => {
    const now = new Date();
    utimes(lock, now, now).catch(() => undefined);
  }, RENEW_MS);
  try {
    return await action();
  } finally {
    clearInterval(timer);
  }
};

/**
 * Sets the hooks' own Node up, unless it is there. Hooks that start together
 * take turns, so that one does it and the others find it done.
 *
 * @param home - The user's home folder.
 * @param env - The environment.
 * @param sources - Where it can come from.
 * @returns `null` when it is there, else why it isn't.
 */
export const setUpOwnNode = async (
  home: string,
  env: HookEnv,
  sources: OwnNodeSources = OWN_NODE_SOURCES,
): Promise<string | null> => {
  const target = ownNodePath(home);
  if (await isRunnable(target)) return null;
  const folder = dirname(dirname(target));
  const failure = `${folder}.failed`;
  const lock = `${folder}.lock`;
  try {
    const locked = await withLock(
      lock,
      async () => {
        if (await isRunnable(target)) return null;
        const standing = await standingFailure(failure);
        if (standing !== null) return standing;
        const reason = await renewing(lock, () =>
          fetchNode(target, env, sources),
        );
        if (reason !== null) await writeFile(failure, reason);
        return reason;
      },
      { waitMs: WAIT_MS, staleMs: STALE_MS },
    );
    return locked.locked ? locked.value : 'another hook was still at it';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};
