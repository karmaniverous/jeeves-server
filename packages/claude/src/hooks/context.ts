/**
 * What every hook works from: its parsed input, settings, the instance file, the plugin's version and the session's state files. Builds it from the hook's stdin, environment and folder; reads the instance file and manifest.
 *
 * @packageDocumentation
 */

import type { InstanceFile } from '../contracts/instanceFile.js';
import { type HookInput, parseHookInput } from './input.js';
import { readInstance, readPluginVersion } from './instance.js';
import type { HookOutput } from './output.js';
import { type HookEnv, type HookSettings, readSettings } from './settings.js';
import { stateFolder, type StatePaths, statePaths } from './state/paths.js';
import type { NewSession } from './state/store.js';

/** What a hook works from. */
export interface HookContext {
  input: HookInput;
  env: HookEnv;
  settings: HookSettings;
  instance: InstanceFile;
  /** This copy of the plugin's version, from its manifest. */
  version: string;
  /** The session's state files. */
  paths: StatePaths;
  /** What a hook that creates the state file records. */
  session: NewSession;
  /** The time now, ISO. */
  now: () => string;
}

/** A hook: its output, or `null` for none. */
export type HookHandler = (context: HookContext) => Promise<HookOutput | null>;

/** Where and when a hook runs. */
export interface HookRun {
  /** What the hook read on stdin. */
  stdin: string;
  env: HookEnv;
  /** The plugin's `hooks/` folder, where the scripts and instance file are. */
  hooksDir: string;
  /** The user's home folder; defaults to the real one. */
  home?: string;
  /** The clock; defaults to the real one. */
  now?: () => Date;
  /** The Node running the hook; defaults to `process.version`. */
  nodeVersion?: string;
}

/** The version a manifest without one is claimed under. */
const UNKNOWN_VERSION = 'unknown';

/**
 * The hook's context.
 *
 * @param run - Its stdin, environment, folder and clock.
 * @returns The context, or `null` when the input or the instance file is
 *   missing or invalid: the hook then does nothing.
 */
export const hookContext = async (
  run: HookRun,
): Promise<HookContext | null> => {
  const input = parseHookInput(run.stdin);
  if (input === null) return null;
  const instance = await readInstance(run.hooksDir);
  if (instance === null) return null;
  const clock = run.now ?? (() => new Date());
  return {
    input,
    env: run.env,
    settings: readSettings(run.env),
    instance,
    version: (await readPluginVersion(run.hooksDir)) ?? UNKNOWN_VERSION,
    paths: statePaths(
      stateFolder(run.env, instance.plugin, run.home),
      input.session_id,
    ),
    session: {
      sessionId: input.session_id,
      cwd: input.cwd,
      // The transcript gate comes with the transcript hooks; until then no
      // session shares.
      decideShare: () => false,
    },
    now: () => clock().toISOString(),
  };
};
