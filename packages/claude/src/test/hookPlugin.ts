/**
 * A temporary installed plugin for hook tests: a `hooks/` folder with the instance file and a manifest beside it, and a home folder for the state. Writes under the OS temp folder. Test support only.
 *
 * @packageDocumentation
 */

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { InstanceFile } from '../contracts/instanceFile.js';
import { type StateFile, stateFileSchema } from '../contracts/stateFile.js';
import type { HookRun } from '../hooks/context.js';
import { newState } from '../hooks/state/store.js';
import { SESSION_ID } from './hookInputs.js';

/** The instance file the plugin carries. */
export const INSTANCE: InstanceFile = {
  v: 1,
  plugin: 'jeeves-example-com',
  publicUrl: 'https://jeeves.example.com',
  publicHost: 'jeeves.example.com',
  displayName: 'Jeeves (jeeves.example.com)',
  serverRange: '>=3.20.0-0 <4.0.0',
  description: 'A test corpus.',
};

/** The plugin's version in its manifest. */
export const VERSION = '0.1.0+abcdef12';

/** A temporary plugin and home. */
export interface TempPlugin {
  /** The plugin's `hooks/` folder. */
  hooksDir: string;
  /** The home folder whose `.claude/jeeves/` holds the state. */
  home: string;
  /** The plugin's state folder under `home`. */
  stateDir: string;
  /** Removes everything. */
  remove: () => Promise<void>;
}

/**
 * Creates a temporary plugin.
 *
 * @param files - What to write: the instance file and manifest, either left
 *   out by `null`.
 * @returns The plugin.
 */
export const tempPlugin = async (
  files: { instance?: unknown; manifest?: unknown } = {},
): Promise<TempPlugin> => {
  const root = await mkdtemp(join(tmpdir(), 'jeeves-hooks-'));
  const hooksDir = join(root, 'plugin', 'hooks');
  await mkdir(hooksDir, { recursive: true });
  await mkdir(join(root, 'plugin', '.claude-plugin'));
  const instance = files.instance === undefined ? INSTANCE : files.instance;
  if (instance !== null)
    await writeFile(join(hooksDir, 'instance.json'), JSON.stringify(instance));
  const manifest =
    files.manifest === undefined
      ? { name: INSTANCE.plugin, version: VERSION }
      : files.manifest;
  if (manifest !== null)
    await writeFile(
      join(root, 'plugin', '.claude-plugin', 'plugin.json'),
      JSON.stringify(manifest),
    );
  const home = join(root, 'home');
  return {
    hooksDir,
    home,
    stateDir: join(home, '.claude', 'jeeves', INSTANCE.plugin),
    remove: () => rm(root, { recursive: true, force: true }),
  };
};

/** The clock the hook tests run at. */
export const T0 = new Date('2026-12-15T01:00:00.000Z');

/**
 * A run of the temporary plugin's hook: an empty environment, the clock at
 * {@link T0}, a new enough Node, no network and an outbox of its own.
 *
 * @param plugin - The plugin.
 * @param stdin - The hook's input.
 * @param overrides - What to change.
 * @returns The run.
 */
export const hookRun = (
  plugin: TempPlugin,
  stdin: string,
  overrides: Partial<HookRun> = {},
): HookRun => ({
  stdin,
  env: {},
  hooksDir: plugin.hooksDir,
  home: plugin.home,
  now: () => T0,
  nodeVersion: 'v24.22.2',
  fetch: () => Promise.reject(new Error('offline')),
  outbox: join(plugin.home, 'outbox'),
  ...overrides,
});

/**
 * The recorded session's state file.
 *
 * @param plugin - The plugin.
 * @returns Its path.
 */
export const stateFileOf = (plugin: TempPlugin): string =>
  join(plugin.stateDir, `${SESSION_ID}.json`);

/**
 * The recorded session's state, parsed.
 *
 * @param plugin - The plugin.
 * @returns The state.
 */
export const stateOf = async (plugin: TempPlugin): Promise<StateFile> =>
  stateFileSchema.parse(
    JSON.parse(await readFile(stateFileOf(plugin), 'utf8')),
  );

/**
 * Writes the recorded session's state.
 *
 * @param plugin - The plugin.
 * @param state - The state.
 */
export const writeStateOf = async (
  plugin: TempPlugin,
  state: StateFile,
): Promise<void> => {
  await mkdir(plugin.stateDir, { recursive: true });
  await writeFile(stateFileOf(plugin), JSON.stringify(state));
};

/**
 * Writes a new state for the recorded session, with changes.
 *
 * @param plugin - The plugin.
 * @param changes - What to change in a new state.
 */
export const writeNewStateOf = (
  plugin: TempPlugin,
  changes: Partial<StateFile>,
): Promise<void> =>
  writeStateOf(plugin, {
    ...newState(
      { sessionId: SESSION_ID, cwd: '/w', decideShare: () => false },
      T0.toISOString(),
    ),
    ...changes,
  });
