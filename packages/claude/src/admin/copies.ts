/**
 * Finds every jeeves-tools a shell would find on `PATH`, in its order, with each one's version and the npm prefix it is installed under. Each Node version (nvm and the like) has its own global installs, so there can be several. Reads the file system; runs a launcher that leads to no package, to ask its version.
 *
 * @packageDocumentation
 */

import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, realpath, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';

import { readJson } from '../hooks/instance.js';

/** The npm package, as its folder is named under `node_modules`. */
const PACKAGE = '@karmaniverous/jeeves-tools';

/** One installed jeeves-tools. */
export interface ToolsCopy {
  /** The command found on `PATH`. */
  path: string;
  /** Its package's version, or `null` when it can't be told. */
  version: string | null;
  /** The npm global prefix it is under, or `null` when it is under none. */
  prefix: string | null;
}

/**
 * A folder's version, when it holds jeeves-tools.
 *
 * @param root - The folder.
 * @returns The version, or `null`.
 */
const versionAt = async (root: string): Promise<string | null> => {
  const manifest = (await readJson(join(root, 'package.json'))) as {
    name?: unknown;
    version?: unknown;
  } | null;
  return manifest?.name === PACKAGE && typeof manifest.version === 'string'
    ? manifest.version
    : null;
};

/**
 * The package a command's file belongs to: the nearest folder above it that
 * holds jeeves-tools.
 *
 * @param file - The command's real file.
 * @returns The folder and its version, or `null`.
 */
const packageAbove = async (
  file: string,
): Promise<{ root: string; version: string } | null> => {
  for (let dir = dirname(file); dir !== dirname(dir); dir = dirname(dir)) {
    const version = await versionAt(dir);
    if (version !== null) return { root: dir, version };
  }
  return null;
};

/**
 * Whether a file is there and may be run.
 *
 * @param file - The file.
 * @returns Whether it is.
 */
const runnable = async (file: string): Promise<boolean> => {
  try {
    await access(file, constants.X_OK);
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
};

/**
 * The npm global prefix a folder on `PATH` serves: the folder itself on
 * Windows, its parent elsewhere (`<prefix>/bin`).
 *
 * @param dir - The folder.
 * @param windows - It is Windows.
 * @returns The prefix and where jeeves-tools would be under it.
 */
const prefixOf = (
  dir: string,
  windows: boolean,
): { prefix: string; root: string } | null => {
  if (windows) return { prefix: dir, root: join(dir, 'node_modules', PACKAGE) };
  if (basename(dir) !== 'bin') return null;
  const prefix = dirname(dir);
  return { prefix, root: join(prefix, 'lib', 'node_modules', PACKAGE) };
};

/**
 * How long a launcher may take to say its version. Asked before and after an
 * install, it must fit beside that in the start hook's 240 seconds.
 */
export const ASK_TIMEOUT_MS = 5000;

/**
 * The version a command gives for itself: a launcher (pnpm's, a version
 * manager's) leads to its package only by running it.
 *
 * @param path - The command.
 * @returns The version, or `null` when it gives none.
 */
const askVersion = (path: string): Promise<string | null> =>
  new Promise((resolve) => {
    const options = { timeout: ASK_TIMEOUT_MS, killSignal: 'SIGKILL' } as const;
    execFile(path, ['--version'], options, (error, stdout) => {
      const said = stdout.trim();
      resolve(error === null && /^\d+\.\d+\.\d+\S*$/.test(said) ? said : null);
    }).stdin?.end();
  });

/**
 * The jeeves-tools in one folder on `PATH`.
 *
 * @param dir - The folder.
 * @param windows - It is Windows, where npm writes a `.cmd` launcher.
 * @returns The copy and what identifies it, or `null` when there is none.
 */
const copyIn = async (
  dir: string,
  windows: boolean,
): Promise<{ copy: ToolsCopy; id: string } | null> => {
  const path = join(dir, windows ? 'jeeves-tools.cmd' : 'jeeves-tools');
  if (!(await runnable(path))) return null;
  const real = await realpath(path);
  const global = prefixOf(dir, windows);
  const installed = global === null ? null : await versionAt(global.root);
  const found = windows ? null : await packageAbove(real);
  const root =
    found?.root ??
    (installed === null || global === null
      ? real
      : await realpath(global.root));
  return {
    copy: {
      path,
      version:
        found?.version ??
        installed ??
        (windows ? null : await askVersion(path)),
      prefix: installed === null ? null : (global?.prefix ?? null),
    },
    id: root,
  };
};

/**
 * Every jeeves-tools on `PATH`, the one a shell runs first. A package that
 * several folders lead to counts once.
 *
 * @param path - `PATH`.
 * @param platform - The operating system.
 * @returns The copies.
 */
export const findCopies = async (
  path: string,
  platform: NodeJS.Platform,
): Promise<ToolsCopy[]> => {
  const windows = platform === 'win32';
  const dirs = path.split(windows ? ';' : ':').filter((dir) => isAbsolute(dir));
  const found = await Promise.all(dirs.map((dir) => copyIn(dir, windows)));
  const byId = new Map<string, ToolsCopy>();
  for (const entry of found)
    if (entry !== null && !byId.has(entry.id)) byId.set(entry.id, entry.copy);
  return [...byId.values()];
};
