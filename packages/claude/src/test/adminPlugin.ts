/**
 * A temporary installed `jeeves-admin` for its hooks' tests: the generated plugin written to disk, a folder of npm global prefixes beside it, and runs of its hooks with no network and an install that only records. Writes under the OS temp folder. Test support only.
 *
 * @packageDocumentation
 */

import {
  chmod,
  mkdir,
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { unzipSync } from 'fflate';

import { type AdminRun, runAdminHook } from '../admin/run.js';
import {
  generateAdmin,
  type GenerateAdminResult,
} from '../generate/generateAdmin.js';
import { hookInputs, stdinOf } from './hookInputs.js';
import { sampleAdminInputs } from './sample.js';

/** The plugin, generated once. */
export const ADMIN: GenerateAdminResult = generateAdmin(sampleAdminInputs);

/** A temporary installed plugin. */
export interface TempAdmin {
  /** The folder everything is in. */
  root: string;
  /** The plugin's `hooks/` folder. */
  hooksDir: string;
  /** The package file's path in the plugin. */
  tgz: string;
  /** Removes everything. */
  remove: () => Promise<void>;
}

/**
 * Writes the plugin to a temporary folder.
 *
 * @returns The plugin.
 */
export const tempAdmin = async (): Promise<TempAdmin> => {
  // macOS's temp folder is a link, and the hooks report real paths.
  const root = await realpath(await mkdtemp(join(tmpdir(), 'jeeves-admin-')));
  for (const [path, bytes] of Object.entries(unzipSync(ADMIN.plugin.zip))) {
    const file = join(root, 'plugin', path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }
  return {
    root,
    hooksDir: join(root, 'plugin', 'hooks'),
    tgz: join(root, 'plugin', 'tools', ADMIN.tools.file),
    remove: () => rm(root, { recursive: true, force: true }),
  };
};

/** The package's folder under a `node_modules`. */
const PACKAGE = join('node_modules', '@karmaniverous', 'jeeves-tools');

/**
 * Installs a stand-in for jeeves-tools under a prefix, laid out as npm does.
 *
 * @param prefix - The prefix.
 * @param version - Its version.
 * @param windows - Laid out as on Windows.
 * @returns The folder that belongs on `PATH`.
 */
export const installCopy = async (
  prefix: string,
  version: string,
  windows = false,
): Promise<string> => {
  const root = windows ? join(prefix, PACKAGE) : join(prefix, 'lib', PACKAGE);
  const script = join(root, 'dist', 'cli', 'jeeves-tools', 'index.js');
  await mkdir(dirname(script), { recursive: true });
  await writeFile(script, '#!/usr/bin/env node\n');
  await chmod(script, 0o755);
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ name: '@karmaniverous/jeeves-tools', version }),
  );
  if (windows) {
    const launcher = join(prefix, 'jeeves-tools.cmd');
    await writeFile(launcher, '@echo off\r\n');
    await chmod(launcher, 0o755);
    return prefix;
  }
  const bin = join(prefix, 'bin');
  await mkdir(bin, { recursive: true });
  await symlink(script, join(bin, 'jeeves-tools'));
  return bin;
};

/**
 * A run of the temporary plugin's hook on Linux: no `PATH`, the Node
 * jeeves-tools needs, no network, and an install that mustn't be reached.
 *
 * @param admin - The plugin.
 * @param stdin - The hook's input.
 * @param overrides - What to change.
 * @returns The run.
 */
export const adminRun = (
  admin: TempAdmin,
  stdin: string,
  overrides: Partial<AdminRun> = {},
): AdminRun => ({
  stdin,
  env: {},
  hooksDir: admin.hooksDir,
  nodeVersion: 'v24.22.2',
  platform: 'linux',
  fetch: () => Promise.reject(new Error('offline')),
  install: () => Promise.resolve('unexpected install'),
  ...overrides,
});

/**
 * Runs the start hook.
 *
 * @param admin - The plugin.
 * @param overrides - What differs from {@link adminRun}'s run.
 * @param input - The hook's input.
 * @returns What it tells Claude, or `null` when it says nothing.
 */
export const startNote = async (
  admin: TempAdmin,
  overrides: Partial<AdminRun> = {},
  input: object = hookInputs.sessionStart,
): Promise<string | null> => {
  const output = await runAdminHook(
    'session-start',
    adminRun(admin, stdinOf(input), overrides),
  );
  const said = output?.hookSpecificOutput?.additionalContext ?? null;
  if (said?.includes('{{')) throw new Error(`A name wasn't filled in: ${said}`);
  return said;
};
