/**
 * The file the instances' plugins share about a session: found beside their own state folders, changed under a lock of its own, and removed long after its last change. Whoever changes it works out which instance gets the transcript. Reads, writes and removes files.
 *
 * @packageDocumentation
 */

import { readdir, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import {
  type SessionSharing,
  sessionSharingSchema,
} from '../../contracts/sessionSharing.js';
import type { HookContext } from '../context.js';
import { type LockTimings, withLock } from '../state/lock.js';
import {
  LEFTOVER,
  sessionIdOf,
  type StatePaths,
  statePaths,
} from '../state/paths.js';
import { readStateFile, writeState } from '../state/store.js';
import { decide } from './decide.js';

/** A file unchanged for this long is removed: as long as a server keeps an `on`. */
export const KEEP_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * The session's shared file, in `~/.claude/jeeves/sessions/`.
 *
 * @param paths - The plugin's own files of the session.
 * @param sessionId - The session's id.
 * @returns Its paths.
 */
export const sharingPaths = (
  paths: StatePaths,
  sessionId: string,
): StatePaths => statePaths(join(dirname(paths.folder), 'sessions'), sessionId);

/**
 * Marks instances as being asked, or no longer.
 *
 * @param file - The shared file.
 * @param plugins - Their plugins.
 * @param checking - Whether Claude was told to ask them.
 * @returns The file with the marks.
 */
export const markChecking = (
  file: SessionSharing,
  plugins: readonly string[],
  checking: boolean,
): SessionSharing => ({
  ...file,
  instances: Object.fromEntries(
    Object.entries(file.instances).map(([plugin, instance]) => [
      plugin,
      plugins.includes(plugin) ? { ...instance, checking } : instance,
    ]),
  ),
});

/** The plugins whose instances Claude was told to ask, and that haven't answered. */
export const beingChecked = ({ instances }: SessionSharing): string[] =>
  Object.entries(instances).flatMap(([plugin, { checking }]) =>
    checking === true ? [plugin] : [],
  );

/** A new file, with no plugin in it. */
const EMPTY: SessionSharing = {
  v: 1,
  instances: {},
  chosen: null,
  turned: false,
  told: '',
  asked: false,
  askedAgain: false,
  held: [],
  parentLine: false,
  updatedAt: new Date(0).toISOString(),
};

/**
 * Reads a session's shared file.
 *
 * @param context - The hook's context.
 * @param sessionId - The session; the hook's own by default.
 * @returns The file, or `null` without one.
 * @throws UnreadableStateError when it isn't one this version knows.
 */
export const readSharing = (
  context: HookContext,
  sessionId: string = context.input.session_id,
): Promise<SessionSharing | null> =>
  readStateFile(
    sharingPaths(context.paths, sessionId).file,
    sessionSharingSchema,
  );

/**
 * The names of the other instances whose plugins are in a session.
 *
 * @param context - The hook's context.
 * @param sessionId - The session; the hook's own by default.
 * @returns The names; none without a readable shared file.
 */
export const otherInstances = async (
  context: HookContext,
  sessionId?: string,
): Promise<string[]> => {
  const file = await readSharing(context, sessionId).catch(() => null);
  return Object.entries(file?.instances ?? {}).flatMap(([plugin, { name }]) =>
    plugin === context.instance.plugin ? [] : [name],
  );
};

/**
 * Changes a session's shared file under its lock, and works out again which
 * instance gets the transcript.
 *
 * @param context - The hook's context.
 * @param change - The change: the new file, or `null` to leave it as it is.
 * @param sessionId - The session; the hook's own by default.
 * @param timings - How long to wait for a busy lock.
 * @returns The file after the change, or `null` when nothing was changed or
 *   the lock wasn't taken in time.
 */
export const changeSharing = async (
  context: HookContext,
  change: (file: SessionSharing) => SessionSharing | null,
  sessionId: string = context.input.session_id,
  timings?: LockTimings,
): Promise<SessionSharing | null> => {
  const paths = sharingPaths(context.paths, sessionId);
  const result = await withLock(
    paths.lock,
    async () => {
      const next = change((await readSharing(context, sessionId)) ?? EMPTY);
      if (next === null) return null;
      const outcome = decide(next);
      const written: SessionSharing = {
        ...next,
        chosen: outcome.kind === 'saved' ? outcome.at.plugin : null,
        updatedAt: context.now(),
      };
      await writeState(paths.file, written);
      return written;
    },
    timings,
  );
  return result.locked ? result.value : null;
};

/**
 * Removes the shared files, and what hooks that died left beside them, once
 * they are old.
 *
 * @param paths - The plugin's own files of a session.
 * @param leftoverMs - How old a leftover has to be.
 */
export const sweepSharing = async (
  paths: StatePaths,
  leftoverMs: number,
): Promise<void> => {
  const { folder } = sharingPaths(paths, '-');
  for (const name of await readdir(folder).catch((): string[] => [])) {
    if (sessionIdOf(name) === null && !LEFTOVER.test(name)) continue;
    const file = join(folder, name);
    const age = LEFTOVER.test(name) ? leftoverMs : KEEP_MS;
    const changed = await stat(file).catch(() => null);
    if (changed !== null && Date.now() - changed.mtimeMs >= age)
      await rm(file, { force: true });
  }
};
