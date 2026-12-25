/**
 * Loads the config file after somebody changed it, by hand (`watchConfigFile.ts`) or through the file routes (`fileWriting.ts`), and logs the outcome the same way for both: loaded, what waits for a restart, or why the running settings stay. Reads the config file; logs.
 *
 * @packageDocumentation
 */

import {
  type ConfigLoadError,
  pendingRestartSettings,
  reloadConfig,
} from './index.js';

/** Where a config change is reported. */
export interface ConfigLogger {
  /** A change was loaded. */
  info(message: string): void;
  /** A change wasn't loaded, or waits for a restart. */
  warn(message: string): void;
}

/**
 * Load the changed file and log what came of it.
 *
 * @param logger - Where to report.
 * @returns Why the file can't be loaded (the running settings stay), or
 *   undefined once it is loaded.
 */
export function loadConfigChange(
  logger: ConfigLogger,
): ConfigLoadError | undefined {
  const failure = reloadConfig();
  if (failure) {
    logger.warn(
      `The config file changed but can't be loaded, so the running settings stay: ${failure.message}`,
    );
    return failure;
  }
  logger.info('The config file changed and was loaded.');
  const pending = pendingRestartSettings();
  if (pending.length > 0)
    logger.warn(`Settings that wait for a restart: ${pending.join(', ')}`);
  return undefined;
}
