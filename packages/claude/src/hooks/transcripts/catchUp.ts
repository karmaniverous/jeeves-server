/**
 * Catch-up and cleanup, a separate `async` `SessionStart` hook (Claude plugin spec §4.7, §4.13): sends what earlier sessions on this machine left unsent, deletes a session's state once Claude Code has deleted its logs, and sweeps files left by hooks that died. Reads, writes and removes files in the state folder; sends requests.
 *
 * @packageDocumentation
 */

import { access, readdir, rm, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';

import type { HookContext, HookHandler } from '../context.js';
import { withLock } from '../state/lock.js';
import { type StatePaths, statePaths } from '../state/paths.js';
import { readState } from '../state/store.js';
import { shipJob } from './hooks.js';
import { shipLog } from './ship.js';

/** A session whose state changed more recently than this may still be running. */
export const IDLE_MS = 60 * 60 * 1000;

/** Catch-up stops starting sends after this long, within the hook's timeout. */
export const CATCH_UP_BUDGET_MS = 20_000;

/** A state file's name: a session id and `.json`. */
const STATE_FILE = /^([\w-]{1,128})\.json$/;

/** Files a hook that died can leave: temporary writes, moved-aside locks, locks. */
const LEFTOVER = /\.(?:tmp|stale|lock|lock\.break)$/;

/**
 * When a file last changed, or `null` when it can't be read (gone).
 *
 * @param path - The file.
 * @returns Its modification time in milliseconds.
 */
const changedAt = (path: string): Promise<number | null> =>
  stat(path).then(
    (stats) => stats.mtimeMs,
    () => null,
  );

/**
 * Whether any of the paths exists.
 *
 * @param paths - The paths.
 * @returns Whether one does.
 */
const anyExists = async (paths: readonly string[]): Promise<boolean> => {
  for (const path of paths)
    if (
      await access(path).then(
        () => true,
        () => false,
      )
    )
      return true;
  return false;
};

/**
 * Deletes a session's state file, under its lock, if its logs are still all
 * gone.
 *
 * @param paths - The session's files.
 */
const deleteIfGone = async (paths: StatePaths): Promise<void> => {
  await withLock(paths.lock, async () => {
    const state = await readState(paths.file);
    if (state === null) return;
    const logs = Object.values(state.logs).map((log) => log.path);
    if (!(await anyExists(logs))) await rm(paths.file, { force: true });
  });
};

/**
 * Catches one earlier session up, or deletes its state.
 *
 * @param context - The hook's context.
 * @param paths - That session's files.
 * @param deadline - When to stop starting sends.
 */
const catchUpSession = async (
  context: HookContext,
  paths: StatePaths,
  deadline: number,
): Promise<void> => {
  const state = await readState(paths.file);
  const changed = await changedAt(paths.file);
  if (state === null || changed === null) return;
  if (state.endedAt === undefined && Date.now() - changed < IDLE_MS) return;
  const logs = Object.entries(state.logs);
  if (!(await anyExists(logs.map(([, log]) => log.path)))) {
    await deleteIfGone(paths);
    return;
  }
  if (!context.settings.shareTranscripts || !state.share) return;
  const session = {
    sessionId: state.sessionId,
    cwd: state.cwd,
    decideShare: () => false,
  };
  for (const [log] of logs) {
    if (Date.now() >= deadline) return;
    const job = shipJob(context, log);
    await shipLog({
      ...job,
      paths,
      session,
      deadline,
      final: false,
    });
  }
};

/**
 * Removes a leftover file once it is old enough that no live hook holds it.
 *
 * @param path - The file.
 */
const sweep = async (path: string): Promise<void> => {
  const changed = await changedAt(path);
  if (changed !== null && Date.now() - changed >= IDLE_MS)
    await rm(path, { force: true });
};

/**
 * The catch-up hook.
 *
 * @param context - The hook's context.
 * @returns No output.
 */
export const catchUpHook: HookHandler = async (context) => {
  const deadline = Date.now() + CATCH_UP_BUDGET_MS;
  const { folder } = context.paths;
  // No folder (or one that can't be read): nothing to catch up.
  const names = await readdir(folder).catch((): string[] => []);
  const own = basename(context.paths.file);
  for (const name of names.sort()) {
    const path = join(folder, name);
    const session = STATE_FILE.exec(name);
    try {
      if (session !== null && name !== own)
        await catchUpSession(context, statePaths(folder, session[1]), deadline);
      else if (LEFTOVER.test(name)) await sweep(path);
    } catch {
      // One session's trouble leaves the others to be caught up.
    }
  }
  return null;
};
