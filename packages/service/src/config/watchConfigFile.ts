/**
 * Loads the config file when somebody changes it outside the server (issue #402): an editor on the host, a script, another service. It looks at the file about once a second, which works alike on every system, for a file replaced by a rename and through a link, and loads it once it has been still for a moment, so a file saved in steps is read whole. A file that can't be read is tried again; one that can't be loaded leaves the running config in place and is reported (`loadConfigChange.ts`). The server's own writes load at once and are skipped here. Reads the config file; logs.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import { errorText } from '../util/errorText.js';
import { configFileChanged, configFileUnread, getConfig } from './index.js';
import { type ConfigLogger, loadConfigChange } from './loadConfigChange.js';

/** How often the file is looked at, and how long it must be still (ms). */
export interface WatchTiming {
  /** Between two looks. */
  intervalMs: number;
  /** From the last change seen to loading it. */
  settleMs: number;
}

const DEFAULT_TIMING: WatchTiming = { intervalMs: 1000, settleMs: 500 };

/** Load the file if its text isn't the last one tried. Never throws. */
function loadChange(logger: ConfigLogger): void {
  if (!configFileChanged()) return;
  try {
    loadConfigChange(logger);
  } catch (error) {
    logger.warn(`Config reload failed: ${errorText(error)}`);
  }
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
  logger: ConfigLogger,
  { intervalMs, settleMs }: WatchTiming = DEFAULT_TIMING,
): () => void {
  const { configPath } = getConfig();
  let timer: NodeJS.Timeout | undefined;
  const after = (ms: number, run: () => void): void => {
    clearTimeout(timer);
    timer = setTimeout(run, ms);
    timer.unref();
  };
  // Held by another program: letting go of a file changes nothing the watch
  // would see, so look until it can be read.
  const awaitReadable = (): void => {
    after(intervalMs, () => {
      if (configFileChanged()) changed();
      else awaitReadable();
    });
  };
  const changed = (): void => {
    after(settleMs, () => {
      loadChange(logger);
      if (configFileUnread()) awaitReadable();
    });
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
