/**
 * The running config: a singleton loaded from the config file (`loadConfig.ts`), kept while the file can't be loaded, and reloaded on demand. Exposes getConfig(), initConfig(), resetConfig(), reloadConfig() and onConfigReload(), why the file can't be loaded (configLoadError()) and what waits for a restart (pendingRestartSettings()). Reads the config file.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import { configProblem } from './configFileError.js';
import { configFileOf, parseConfig } from './loadConfig.js';
import { restartSettingsOf } from './restartSettings.js';
import type { RuntimeConfig } from './types.js';

export { loadConfig } from './loadConfig.js';

let configInstance: RuntimeConfig | null = null;
let lastConfigPath: string | undefined;

/** The config the process started with: what is read only at start. */
let startedConfig: RuntimeConfig | null = null;

/** The file's text at the last load, good or bad; null when unread. */
let lastText: string | null = null;

/** Why the config file as it is now isn't the one running. */
export interface ConfigLoadError {
  /** What is wrong, without the host's path. */
  message: string;
  /** When the load failed (ISO). */
  at: string;
}

let loadError: ConfigLoadError | undefined;

/** Load the file, remembering its text for {@link configFileChanged}. */
function loadRemembered(configPath?: string): RuntimeConfig {
  lastText = null;
  const file = configFileOf(configPath);
  lastText = fs.readFileSync(file, 'utf8');
  return parseConfig(file, lastText);
}

/**
 * Check if the config singleton has been initialized.
 */
export function isConfigInitialized(): boolean {
  return configInstance !== null;
}

/**
 * Get the singleton config instance. Initializes on first call.
 * @throws If config has not been initialized — call initConfig() first.
 */
export function getConfig(): RuntimeConfig {
  if (!configInstance) {
    throw new Error(
      'Config not initialized. Call initConfig() before getConfig().',
    );
  }
  return configInstance;
}

/**
 * Initialize the config singleton. Must be called once at startup.
 * @param configPath - Optional explicit path to a config file.
 */
export function initConfig(configPath?: string): RuntimeConfig {
  lastConfigPath = configPath;
  configInstance = loadRemembered(configPath);
  startedConfig = configInstance;
  loadError = undefined;
  return configInstance;
}

/**
 * Reload the config singleton from the last-used config path.
 * Call after mutating state that affects resolved config (e.g., key rotation).
 *
 * @throws When the file can't be loaded; the running config stays, and
 *   {@link configLoadError} says why until a load succeeds.
 */
export function resetConfig(): void {
  try {
    configInstance = loadRemembered(lastConfigPath);
    loadError = undefined;
  } catch (err) {
    loadError = { message: configProblem(err), at: new Date().toISOString() };
    throw err;
  }
  for (const listener of reloadListeners) listener(configInstance);
}

/**
 * {@link resetConfig} for a file somebody else wrote: one that can't be
 * loaded is an answer, not an exception.
 *
 * @returns Why the file can't be loaded (the running config stays), or
 *   undefined once it is loaded.
 */
export function reloadConfig(): ConfigLoadError | undefined {
  try {
    resetConfig();
    return undefined;
  } catch (err) {
    // A listener's own failure isn't the file's.
    if (!loadError) throw err;
    return loadError;
  }
}

/**
 * Why the config file can't be loaded, while the server runs on older
 * settings.
 *
 * @returns It, or undefined while the file is the one running.
 */
export const configLoadError = (): ConfigLoadError | undefined => loadError;

/**
 * Whether the config file's text differs from the last one loaded (or
 * refused): false after the server's own writes, which load at once.
 *
 * @returns Whether it does.
 */
export function configFileChanged(): boolean {
  let text: string | null = null;
  try {
    text = fs.readFileSync(getConfig().configPath, 'utf8');
  } catch {
    // Missing or unreadable: a change, unless it already was.
  }
  return text !== lastText;
}

/**
 * Whether the last load couldn't read the file at all (missing, or held by
 * another program), as opposed to refusing its text.
 *
 * @returns Whether it couldn't.
 */
export const configFileUnread = (): boolean => lastText === null;

/**
 * The settings whose loaded value waits for a restart: those read only at
 * start that now differ from what the process started with.
 *
 * @returns Their dotted paths in the config file.
 */
export const pendingRestartSettings = (): string[] =>
  configInstance && startedConfig
    ? restartSettingsOf(startedConfig, configInstance)
    : [];

/** What runs after each {@link resetConfig}. */
const reloadListeners = new Set<(config: RuntimeConfig) => void>();

/**
 * Run a listener after each config reload ({@link resetConfig}): a config
 * apply, a key rotation or any other change made to the file.
 *
 * @param listener - Called with the reloaded config; must not throw.
 * @returns A function that removes the listener.
 */
export function onConfigReload(
  listener: (config: RuntimeConfig) => void,
): () => void {
  reloadListeners.add(listener);
  return () => {
    reloadListeners.delete(listener);
  };
}

/**
 * Clear the config singleton (for testing only).
 */
export function clearConfig(): void {
  configInstance = null;
  startedConfig = null;
  lastText = null;
  loadError = undefined;
}
