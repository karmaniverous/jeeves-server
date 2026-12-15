/**
 * The per-session state file (Claude plugin spec §4.13): read and checked against its contract, created by the first hook that finds none, and changed under the lock by writing a temporary file and renaming it over the old one. Reads and writes files.
 *
 * @packageDocumentation
 */

import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

import type { z } from 'zod';

import { type StateFile, stateFileSchema } from '../../contracts/stateFile.js';
import { parseJson } from '../json.js';
import { isFsError, type LockTimings, withLock } from './lock.js';
import type { StatePaths } from './paths.js';

/** A state file that exists but isn't a version-1 state file. */
export class UnreadableStateError extends Error {
  constructor(file: string) {
    super(`Unreadable state file: ${file}`);
    this.name = 'UnreadableStateError';
  }
}

/**
 * A state file read against its schema.
 *
 * @param file - The state file.
 * @param schema - Its schema.
 * @returns The state, or `null` when there is no file.
 * @throws UnreadableStateError when the file doesn't match the schema; the
 *   hook then leaves it alone.
 */
export const readStateFile = async <T>(
  file: string,
  schema: z.ZodType<T>,
): Promise<T | null> => {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (isFsError(error, 'ENOENT')) return null;
    throw error;
  }
  const parsed = schema.safeParse(parseJson(text));
  if (!parsed.success) throw new UnreadableStateError(file);
  return parsed.data;
};

/**
 * A session's state.
 *
 * @param file - The state file.
 * @returns The state, or `null` when there is no file.
 * @throws UnreadableStateError when the file isn't a state file this
 *   version knows; the hook then leaves it alone.
 */
export const readState = (file: string): Promise<StateFile | null> =>
  readStateFile(file, stateFileSchema);

/** The errors a rename meets on Windows while another process has the file open. */
const BUSY = ['EPERM', 'EACCES', 'EBUSY'];

/** How often a busy rename is tried. */
const RENAME_TRIES = 3;

/**
 * Renames a file over another, trying again briefly while the target is
 * busy (open in another process, on Windows).
 *
 * @param from - The file.
 * @param to - Its new name.
 */
const renameOver = async (from: string, to: string): Promise<void> => {
  for (let attempt = 1; ; attempt++) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      if (
        attempt >= RENAME_TRIES ||
        !BUSY.some((code) => isFsError(error, code))
      )
        throw error;
      await sleep(20 * attempt);
    }
  }
};

/**
 * Writes a state file whole: a temporary file beside it, renamed over it.
 *
 * @param file - The state file.
 * @param state - The state.
 */
export const writeState = async (
  file: string,
  state: object,
): Promise<void> => {
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, `${JSON.stringify(state, null, 2)}\n`);
    await renameOver(temp, file);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
};

/** What a hook that creates the state file knows. */
export interface NewSession {
  sessionId: string;
  /** The session's working directory, from the hook input. */
  cwd: string;
  /** Decides the transcript gate for the session. */
  decideShare: (cwd: string) => boolean;
  /**
   * The session's own log (`transcript_path`), recorded whatever the gate
   * decides, so that catch-up knows the session's state is in use while the
   * log is kept.
   */
  logPath?: string;
}

/**
 * What updating another session's state records, should its file be gone by
 * then: that session, which doesn't share.
 *
 * @param sessionId - The session's id.
 * @param cwd - Its working directory.
 * @returns The session.
 */
export const otherSession = (sessionId: string, cwd: string): NewSession => ({
  sessionId,
  cwd,
  decideShare: () => false,
});

/**
 * A new session's state.
 *
 * @param session - The session, its working directory and the gate.
 * @param now - The time, ISO.
 * @returns The state, nothing claimed, sent or seen yet; the session's log
 *   recorded, when known.
 */
export const newState = (session: NewSession, now: string): StateFile => ({
  v: 1,
  sessionId: session.sessionId,
  createdAt: now,
  updatedAt: now,
  cwd: session.cwd,
  share: session.decideShare(session.cwd),
  claims: {},
  searched: false,
  ownNameSeen: false,
  reminders: {
    filesystem: { count: 0, answered: false },
    web: { count: 0, answered: false },
  },
  logs:
    session.logPath === undefined || session.logPath === ''
      ? {}
      : { main: { path: session.logPath, acked: 0 } },
  failures: { count: 0, sinceNotice: 0, lastAt: null, lastStatus: null },
});

/**
 * A change to the state: the new state, or `null` to leave it as it is.
 * `created` says this hook just created the file.
 */
export type StateChange = (
  state: StateFile,
  created: boolean,
) => StateFile | null;

/** What {@link updateState} returns once it held the lock. */
export interface StateUpdate {
  /** The state after the change. */
  state: StateFile;
  /** This hook created the file. */
  created: boolean;
  /** The change returned a new state. */
  changed: boolean;
}

/**
 * Locks the session, reads its state (creating it when there is none),
 * applies a change and writes the result, then unlocks.
 *
 * @param paths - The session's files.
 * @param session - What a hook that creates the file records.
 * @param change - The change.
 * @param now - The time, ISO; it becomes `updatedAt` of a written state.
 * @param timings - The lock's timings.
 * @returns The outcome, or `null` when the lock wasn't taken in time.
 */
export const updateState = async (
  paths: StatePaths,
  session: NewSession,
  change: StateChange,
  now: string,
  timings?: LockTimings,
): Promise<StateUpdate | null> => {
  const result = await withLock(
    paths.lock,
    async (): Promise<StateUpdate> => {
      const existing = await readState(paths.file);
      const created = existing === null;
      const state = existing ?? newState(session, now);
      const next = change(state, created);
      if (next === null && !created) return { state, created, changed: false };
      const written = { ...(next ?? state), updatedAt: now };
      await writeState(paths.file, written);
      return { state: written, created, changed: next !== null };
    },
    timings,
  );
  return result.locked ? result.value : null;
};

/**
 * Changes an existing state under the lock without creating the file or
 * moving `updatedAt`, which stays the time of the session's own last
 * change: for a hook that changes another session's bookkeeping.
 *
 * @param paths - The session's files.
 * @param change - The change; `null` leaves the state as it is.
 * @param timings - The lock's timings.
 * @returns Whether a change was written.
 */
export const amendState = async (
  paths: StatePaths,
  change: (state: StateFile) => StateFile | null,
  timings?: LockTimings,
): Promise<boolean> => {
  const result = await withLock(
    paths.lock,
    async (): Promise<boolean> => {
      const state = await readState(paths.file);
      const next = state === null ? null : change(state);
      if (state === null || next === null) return false;
      await writeState(paths.file, { ...next, updatedAt: state.updatedAt });
      return true;
    },
    timings,
  );
  return result.locked && result.value;
};

/**
 * Counts a failed send (Claude plugin spec §4.7): the total, the count since
 * the last notice, and when and why it failed.
 *
 * @param state - The state.
 * @param status - The HTTP status, or why there was none.
 * @param now - The time, ISO.
 * @returns The new state.
 */
export const countFailure = (
  state: StateFile,
  status: number | string,
  now: string,
): StateFile => ({
  ...state,
  failures: {
    count: state.failures.count + 1,
    sinceNotice: state.failures.sinceNotice + 1,
    lastAt: now,
    lastStatus: status,
  },
});
