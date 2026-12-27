/**
 * Whether an instance's tools answered lately on this machine: a plugin that is installed but not signed in is spoken of once a week, not in every session (server spec 3.23, Design 1). Reads and writes one small file in each plugin's state folder.
 *
 * @packageDocumentation
 */

import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { StatePaths } from '../state/paths.js';

/** How long nothing more is said of an instance that isn't connected. */
export const QUIET_MS = 7 * 24 * 60 * 60 * 1000;

/** The file whose time says when a plugin's instance didn't answer. */
const stampOf = (paths: StatePaths, plugin: string): string =>
  join(dirname(paths.folder), plugin, 'not-connected');

/**
 * Notes whether an instance answered.
 *
 * @param paths - This plugin's files of the session.
 * @param plugin - The instance's plugin.
 * @param connected - Whether it did.
 */
export const noteConnected = async (
  paths: StatePaths,
  plugin: string,
  connected: boolean,
): Promise<void> => {
  const stamp = stampOf(paths, plugin);
  if (connected) {
    await rm(stamp, { force: true });
    return;
  }
  await mkdir(dirname(stamp), { recursive: true });
  await writeFile(stamp, '');
};

/**
 * Whether an instance is known not to answer, so that nothing more is said.
 *
 * @param paths - This plugin's files of the session.
 * @param plugin - The instance's plugin.
 * @returns Whether it didn't answer in the last week, and hasn't since.
 */
export const knownDisconnected = async (
  paths: StatePaths,
  plugin: string,
): Promise<boolean> => {
  const noted = await stat(stampOf(paths, plugin)).catch(() => null);
  return noted !== null && Date.now() - noted.mtimeMs < QUIET_MS;
};
