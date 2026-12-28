/**
 * What every hook works from: its parsed input, settings, the instance file, the plugin's version and the session's state files. Builds it from the hook's stdin, environment and folder; reads the instance file and manifest, and the state file for the own-name rule.
 *
 * @packageDocumentation
 */

import type { InstanceFile } from '../contracts/instanceFile.js';
import { type HookInput, parseHookInput } from './input.js';
import { readInstance, readPluginVersion } from './instance.js';
import type { HookOutput } from './output.js';
import { type HookEnv, type HookSettings, readSettings } from './settings.js';
import { stateFolder, type StatePaths, statePaths } from './state/paths.js';
import { type NewSession, readState } from './state/store.js';
import type { ToolNameContext } from './toolNames.js';
import { decideShare } from './transcripts/gate.js';
import { OUTBOX } from './transcripts/ownLog.js';

/** The `fetch` the hooks send requests with. */
export type HookFetch = typeof fetch;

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
  /** Sends requests to the instance. */
  fetch: HookFetch;
  /** Where what goes through the connector waits. */
  outbox: string;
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
  /** Sends requests; defaults to the global `fetch`. */
  fetch?: HookFetch;
  /** Where what goes through the connector waits; defaults to `OUTBOX`. */
  outbox?: string;
}

/** The version a manifest without one is claimed under. */
export const UNKNOWN_VERSION = 'unknown';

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
  const settings = readSettings(run.env);
  return {
    input,
    env: run.env,
    settings,
    instance,
    version: (await readPluginVersion(run.hooksDir)) ?? UNKNOWN_VERSION,
    paths: statePaths(
      stateFolder(run.env, instance.plugin, run.home),
      input.session_id,
    ),
    session: {
      sessionId: input.session_id,
      cwd: input.cwd,
      decideShare: (cwd) => decideShare(settings, cwd),
      logPath: input.transcript_path,
      isFork: input.source === 'fork',
    },
    now: () => clock().toISOString(),
    fetch: run.fetch ?? fetch,
    outbox: run.outbox ?? OUTBOX,
  };
};

/**
 * The folder the session started in, which its commands may have left since.
 *
 * @param context - The hook's context.
 * @returns The folder in the state file; the input's without one.
 */
export const startedIn = async (context: HookContext): Promise<string> =>
  (await readState(context.paths.file))?.cwd ?? context.input.cwd;

/**
 * What the own-name rule needs, given what the session has seen.
 *
 * @param context - The hook's context.
 * @param ownNameSeen - A tool under the plugin's own name was seen.
 * @returns The rule's context.
 */
export const nameContext = (
  context: HookContext,
  ownNameSeen: boolean,
): ToolNameContext => ({
  plugin: context.instance.plugin,
  remote: context.settings.remote,
  ownNameSeen,
});

/**
 * What the own-name rule needs, given what the session's state file says
 * it has seen.
 *
 * @param context - The hook's context.
 * @returns The rule's context; nothing seen without a state file.
 */
export const stateNameContext = async (
  context: HookContext,
): Promise<ToolNameContext> =>
  nameContext(
    context,
    (await readState(context.paths.file))?.ownNameSeen ?? false,
  );
