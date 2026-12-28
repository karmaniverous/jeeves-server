/**
 * Catch-up and cleanup, a separate `async` `SessionStart` hook (Claude plugin spec §4.7, §4.13): sends what earlier sessions on this machine left unsent (until its budget runs out, or a send fails other than by that session's chunk being too large; one failure counted a run), deletes a session's state once Claude Code has deleted its logs, and sweeps files left by hooks that died, with the plugin's own logs and the files the plugins share once they are old. Reads, writes and removes files in the state folder; sends requests.
 *
 * @packageDocumentation
 */

import { access, readdir, rm, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';

import type { HookContext, HookHandler } from '../context.js';
import { sweepSharing } from '../sharing/file.js';
import { withLock } from '../state/lock.js';
import {
  LEFTOVER,
  sessionIdOf,
  type StatePaths,
  statePaths,
} from '../state/paths.js';
import { otherSession, readState } from '../state/store.js';
import { SEND_BUDGET_MS, ship } from './hooks.js';
import { OUTBOX, outboxOf, OWN_LOG, ownLogOf } from './ownLog.js';
import { rejectsContent } from './send.js';

/** A session whose state changed more recently than this may still be running. */
export const IDLE_MS = 60 * 60 * 1000;

/**
 * A session's state that names no log (one an earlier version wrote, or a
 * hook input without `transcript_path`) is deleted only once its session
 * ended, or after this long: Claude Code's default `cleanupPeriodDays`. A log
 * the plugin wrote itself is kept as long.
 */
export const NO_LOG_MS = 30 * 24 * 60 * 60 * 1000;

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
 * Deletes a session's state file, under its lock, unless it changed since
 * it was read.
 *
 * @param paths - The session's files.
 * @param updatedAt - When the state read was last changed.
 */
const deleteUnchanged = async (
  paths: StatePaths,
  updatedAt: string,
): Promise<void> => {
  await withLock(paths.lock, async () => {
    if ((await readState(paths.file))?.updatedAt === updatedAt)
      await rm(paths.file, { force: true });
  });
};

/**
 * Catches one earlier session up, or deletes its state.
 *
 * @param context - The hook's context.
 * @param paths - That session's files.
 * @param deadline - When to stop sending; `0` once a send failed for a
 *   reason that holds for every session, so that the rest is only cleaned up.
 * @param countFailure - Count a failed send: only the run's first is.
 * @returns The status of a failed send, if one failed.
 */
const catchUpSession = async (
  context: HookContext,
  paths: StatePaths,
  deadline: number,
  countFailure: boolean,
): Promise<number | string | undefined> => {
  const state = await readState(paths.file);
  if (state === null) return undefined;
  const ended = state.endedAt !== undefined;
  const age = Date.now() - Date.parse(state.updatedAt);
  if (!ended && age < IDLE_MS) return undefined;
  const logs = Object.entries(state.logs);
  const gone =
    logs.length === 0
      ? ended || age >= NO_LOG_MS
      : !(await anyExists(logs.map(([, log]) => log.path)));
  if (gone) {
    await deleteUnchanged(paths, state.updatedAt);
    return undefined;
  }
  const result = await ship(
    context,
    { deadline, countFailure },
    { paths, session: otherSession(state.sessionId, state.cwd) },
  );
  return result?.failure;
};

/**
 * Removes a file once it is old enough: a leftover, when no live hook holds
 * it, and a log the plugin wrote itself or a folder for Claude, when its
 * session is long over.
 *
 * @param path - The file.
 * @param ageMs - How long ago it last changed, at least.
 */
const sweep = async (path: string, ageMs: number): Promise<void> => {
  const changed = await changedAt(path);
  if (changed !== null && Date.now() - changed >= ageMs)
    await rm(path, { recursive: true, force: true });
};

/**
 * The catch-up hook.
 *
 * @param context - The hook's context.
 * @returns No output.
 */
export const catchUpHook: HookHandler = async (context) => {
  let deadline = Date.now() + SEND_BUDGET_MS;
  let failed = false;
  const { folder } = context.paths;
  // No folder (or one that can't be read): nothing to catch up.
  const names = await readdir(folder).catch((): string[] => []);
  const own = basename(context.paths.file);
  for (const name of names.sort()) {
    const path = join(folder, name);
    const id = sessionIdOf(name);
    try {
      if (id !== null && name !== own) {
        const failure = await catchUpSession(
          context,
          statePaths(folder, id),
          deadline,
          !failed,
        );
        if (failure !== undefined) {
          failed = true;
          // A failure that holds for every session says enough: the rest
          // only gets cleaned up. One session's chunk too large doesn't keep
          // the others from being caught up.
          if (!rejectsContent(failure)) deadline = 0;
        }
      } else if (LEFTOVER.test(name)) await sweep(path, IDLE_MS);
      else if (
        (OWN_LOG.test(name) && path !== ownLogOf(context.paths)) ||
        (OUTBOX.test(name) && path !== outboxOf(context.paths))
      )
        await sweep(path, NO_LOG_MS);
    } catch {
      // One session's trouble leaves the others to be caught up.
    }
  }
  await sweepSharing(context.paths, IDLE_MS).catch(() => undefined);
  return null;
};
