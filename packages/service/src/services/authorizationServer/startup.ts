/**
 * The authorization server at startup (Decisions 131, 143): when the config enables it, load the grant store (reporting any file in `grantDir` that isn't a grant) and start the sweep, now and every 24 hours. Reads the grant folder; logs.
 *
 * @packageDocumentation
 */

import type { RuntimeConfig } from '../../config/types.js';
import { startAuthorizationServer } from './runtime.js';
import { scheduleGrantSweep } from './sweep.js';

/** Where startup reports what it skipped or what failed. */
export interface StartupLog {
  /** A file skipped. */
  warn(message: string): void;
  /** A sweep that failed. */
  error(message: string): void;
}

/**
 * Start the authorization server when the running config enables it.
 *
 * @param currentConfig - The running config, read now and at each sweep.
 * @param log - Where to report.
 * @returns A function that stops the sweep (nothing to stop when off).
 */
export async function startGrants(
  currentConfig: () => RuntimeConfig,
  log: StartupLog,
): Promise<() => void> {
  const state = await startAuthorizationServer(currentConfig(), (file, why) => {
    log.warn(`Grant file skipped: ${file} (${why})`);
  });
  if (!state) return () => undefined;
  return scheduleGrantSweep(currentConfig, (error) => {
    log.error(`Grant sweep failed: ${String(error)}`);
  });
}
