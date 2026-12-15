/**
 * The PR review hooks' state files: one per session under `~/.claude/jeeves/jeeves-skills/` (Claude plugin spec Decision 72), read against their schema and changed under the session lock with the atomic write of §4.13; a sweep removes files untouched for 30 days. Reads, writes and removes files.
 *
 * @packageDocumentation
 */

import { readdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';

import { parseJson } from '../hooks/json.js';
import { isFsError, type LockTimings, withLock } from '../hooks/state/lock.js';
import type { StatePaths } from '../hooks/state/paths.js';
import { writeState } from '../hooks/state/store.js';
import {
  newReviewState,
  type ReviewState,
  reviewStateSchema,
} from './state.js';

/** A file in the folder untouched this long is swept. */
export const SWEEP_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

/** The files a sweep may remove: states, locks and leftover temporaries. */
const SWEPT = /^[\w-]{1,128}\.(?:json|lock|lock\.break|json\.[\w-]+\.tmp)$/;

/**
 * A session's state.
 *
 * @param file - The state file.
 * @returns The state, or `null` when there is no file.
 * @throws Error when the file isn't a state of this version; the hook then
 *   does nothing.
 */
export const readReviewState = async (
  file: string,
): Promise<ReviewState | null> => {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (isFsError(error, 'ENOENT')) return null;
    throw error;
  }
  return reviewStateSchema.parse(parseJson(text));
};

/** A change to the state: the new state, or `null` to leave it. */
export type ReviewChange = (state: ReviewState) => ReviewState | null;

/**
 * Locks the session, reads its state (a new one when there is none),
 * applies a change and writes it, then unlocks.
 *
 * @param paths - The session's files.
 * @param sessionId - The session.
 * @param change - The change.
 * @param now - The time, ISO; it becomes `updatedAt` of a written state.
 * @param timings - The lock's timings.
 * @returns The changed state; `null` when the change made none or the lock
 *   wasn't taken in time.
 */
export const updateReviewState = async (
  paths: StatePaths,
  sessionId: string,
  change: ReviewChange,
  now: string,
  timings?: LockTimings,
): Promise<ReviewState | null> => {
  const result = await withLock(
    paths.lock,
    async (): Promise<ReviewState | null> => {
      const state =
        (await readReviewState(paths.file)) ?? newReviewState(sessionId, now);
      const next = change(state);
      if (next === null) return null;
      const written = { ...next, updatedAt: now };
      await writeState(paths.file, written);
      return written;
    },
    timings,
  );
  return result.locked ? result.value : null;
};

/**
 * Removes the folder's state files untouched for {@link SWEEP_AFTER_MS}.
 *
 * @param folder - The state folder.
 * @param nowMs - The time now, in milliseconds.
 * @returns How many files went.
 */
export const sweepReviewStates = async (
  folder: string,
  nowMs: number,
): Promise<number> => {
  let names: string[];
  try {
    names = await readdir(folder);
  } catch (error) {
    if (isFsError(error, 'ENOENT')) return 0;
    throw error;
  }
  const removed = await Promise.all(
    names
      .filter((name) => SWEPT.test(name))
      .map(async (name) => {
        const path = join(folder, name);
        const { mtimeMs } = await stat(path);
        if (nowMs - mtimeMs < SWEEP_AFTER_MS) return false;
        await rm(path, { force: true });
        return true;
      }),
  );
  return removed.filter(Boolean).length;
};
