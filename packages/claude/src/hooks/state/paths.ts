/**
 * Where the per-session state lives (Claude plugin spec §4.6): `~/.claude/jeeves/<plugin>/`, under `CLAUDE_CONFIG_DIR` when that is set, with `<session_id>.json` and its `<session_id>.lock`. Pure; reads the environment it is given.
 *
 * @packageDocumentation
 */

import { homedir } from 'node:os';
import { join } from 'node:path';

import type { HookEnv } from '../settings.js';

/** One session's files. */
export interface StatePaths {
  /** The plugin's state folder. */
  folder: string;
  /** `<session_id>.json`. */
  file: string;
  /** `<session_id>.lock`. */
  lock: string;
}

/**
 * The state folder of a plugin.
 *
 * @param env - The hook's environment.
 * @param plugin - The plugin's name.
 * @param home - The user's home folder.
 * @returns The folder.
 */
export const stateFolder = (
  env: HookEnv,
  plugin: string,
  home: string = homedir(),
): string => {
  const config = env.CLAUDE_CONFIG_DIR;
  return join(
    config === undefined || config === '' ? join(home, '.claude') : config,
    'jeeves',
    plugin,
  );
};

/**
 * One session's files in a state folder.
 *
 * @param folder - The state folder.
 * @param sessionId - The session's id, already checked as a file name.
 * @returns The paths.
 */
export const statePaths = (folder: string, sessionId: string): StatePaths => ({
  folder,
  file: join(folder, `${sessionId}.json`),
  lock: join(folder, `${sessionId}.lock`),
});

/** Files a hook that died can leave: temporary writes, moved-aside locks, locks. */
export const LEFTOVER = /\.(?:tmp|stale|lock|lock\.break)$/;

/** A state file's name: the session id and `.json`. */
const STATE_FILE = /^([\w-]{1,128})\.json$/;

/**
 * The session id a file in the state folder is the state of.
 *
 * @param name - The file's name.
 * @returns The id, or `null` for any other file.
 */
export const sessionIdOf = (name: string): string | null =>
  STATE_FILE.exec(name)?.[1] ?? null;
