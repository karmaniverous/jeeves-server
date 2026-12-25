/**
 * Loads the config file when somebody changes it outside the server (issue #402): an editor on the host, a script, another service. It looks at the file about once a second, which works alike on every system, for a file replaced by a rename and through a link, and loads it once it has been still for a moment, so a file saved in steps is read whole. A file that can't be loaded leaves the running config in place and is reported. The server's own writes load at once and are skipped here. Reads the config file; logs.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import { errorText } from '../util/errorText.js';
import {
  configFileChanged,
  configLoadError,
  getConfig,
  pendingRestartSettings,
  reloadConfig,
} from './index.js';

/** Where the watch reports. */
export interface WatchLogger {
  /** A change was loaded. */
  info(message: string): void;
  /** A change wasn't loaded, or waits for a restart. */
  warn(message: string): void;
}

/** How often the file is looked at, and how long it must be still (ms). */
export interface WatchTiming {
  /** Between two looks. */
  intervalMs: number;
  /** From the last change seen to loading it. */
  settleMs: number;
}

const DEFAULT_TIMING: WatchTiming = { intervalMs: 1000, settleMs: 500 };

/** Load the file if its text isn't the last one tried. Never throws. */
function loadChange(logger: WatchLogger): void {
  if (!configFileChanged()) return;
  try {
    if (reloadConfig()) {
      logger.warn(
        `The config file changed but can't be loaded, so the running settings stay: ${configLoadError()?.message ?? ''}`,
      );
      return;
    }
  } catch (error) {
    logger.warn(`Config reload failed: ${errorText(error)}`);
    return;
  }
  logger.info('The config file changed and was loaded.');
  const pending = pendingRestartSettings();
  if (pending.length > 0)
    logger.warn(`Settings that wait for a restart: ${pending.join(', ')}`);
}

/**
 * Watch the running config's file, from now on and for a change since it
 * was loaded.
 *
 * @param logger - Where to report.
 * @param timing - How often to look (tests).
 * @returns A function that stops watching.
 */
export function watchConfigFile(
  logger: WatchLogger,
  { intervalMs, settleMs }: WatchTiming = DEFAULT_TIMING,
): () => void {
  const { configPath } = getConfig();
  let timer: NodeJS.Timeout | undefined;
  const changed = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      loadChange(logger);
    }, settleMs);
    timer.unref();
  };
  fs.watchFile(
    configPath,
    { interval: intervalMs, persistent: false },
    changed,
  );
  changed();
  return () => {
    clearTimeout(timer);
    fs.unwatchFile(configPath, changed);
  };
}
