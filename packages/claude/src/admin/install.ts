/**
 * Installs jeeves-tools from the package file the plugin carries, with `npm install -g`: no token, only npm's registry for its public dependencies. Runs `npm`, which writes to its global prefix.
 *
 * @packageDocumentation
 */

import { execFile } from 'node:child_process';
import { dirname } from 'node:path';

import type { HookEnv } from '../hooks/settings.js';

/**
 * How long the install may take: under the hook's own limit (240 seconds in
 * `hooks.json`) less what setting up the hooks' own Node may take, so that a
 * slow one is still reported.
 */
export const INSTALL_TIMEOUT_MS = 165_000;

/** How many of npm's last lines are reported. */
const TAIL_LINES = 15;

/** How an install went: `null`, or why it failed with npm's last lines. */
export type InstallFailure = string | null;

/**
 * Installs a package file globally.
 *
 * @param file - The package file's path.
 * @param env - The environment `npm` runs in.
 * @returns `null` when it worked, else why not.
 */
export type NpmInstall = (
  file: string,
  env: HookEnv,
) => Promise<InstallFailure>;

/**
 * The last lines of what npm printed, a stack trace's own lines left out:
 * they push the reason off the end.
 *
 * @param output - What it printed.
 * @returns Up to {@link TAIL_LINES} lines.
 */
const tail = (output: string): string =>
  output
    .trim()
    .split(/\r?\n/)
    .filter((line) => !/^(?:npm error)?\s+at .*[:)]/.test(line))
    .slice(-TAIL_LINES)
    .join('\n');

/**
 * {@link NpmInstall}, by running `npm`. It runs in the package file's folder,
 * so nothing of the session's project is read.
 *
 * @param file - The package file's path.
 * @param env - The environment.
 * @param timeout - How long it may take.
 * @returns `null` when it worked, else why not.
 */
export const npmInstall = (
  file: string,
  env: HookEnv,
  timeout = INSTALL_TIMEOUT_MS,
): Promise<InstallFailure> =>
  new Promise((resolve) => {
    execFile(
      'npm',
      ['install', '--global', '--no-audit', '--no-fund', file],
      {
        cwd: dirname(file),
        env: { ...env },
        timeout,
        killSignal: 'SIGKILL',
        maxBuffer: 16 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        if (error === null) resolve(null);
        else if (error.killed)
          resolve(
            `npm was stopped after ${String(Math.round(timeout / 1000))} seconds.`,
          );
        else resolve(tail(`${stdout}\n${stderr}`) || error.message);
      },
    );
  });

/**
 * An `npm` command on the global installs, for a message.
 *
 * @param verb - `install` or `uninstall`.
 * @param what - The package file's path, or the package.
 * @param prefix - The global prefix to act on, when it isn't npm's own.
 * @returns The command.
 */
export const npmGlobal = (
  verb: 'install' | 'uninstall',
  what: string,
  prefix: string | null = null,
): string =>
  `npm ${verb} -g${prefix === null ? '' : ` --prefix "${prefix}"`} "${what}"`;
