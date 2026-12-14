/**
 * Reads file trees from disk for `generate()`: this package's own files (`package.json`, `assets/`, `plugin/`, `skills/`) and any folder, such as the host's `skills/general/`. Node file system reads only.
 *
 * @packageDocumentation
 */

import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { type FileTree, prefixed } from './generate/tree.js';

/** The folders of this package that `generate()` reads. */
const PACKAGE_FOLDERS = ['assets', 'plugin', 'skills'] as const;

/**
 * Every file under a folder, by POSIX path inside it. Links are not
 * followed.
 *
 * @param dir - The folder.
 * @returns Its files.
 */
export const readTree = async (dir: string): Promise<FileTree> => {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile());
  const contents = await Promise.all(
    files.map(async (entry) => {
      const path = join(entry.parentPath, entry.name);
      const bytes = new Uint8Array(await readFile(path));
      return [relative(dir, path).split(sep).join('/'), bytes] as const;
    }),
  );
  return Object.fromEntries(contents);
};

/**
 * This package's root: the folder above `dist/` (or `src/` in tests).
 *
 * @returns The absolute path.
 */
export const packageRoot = (): string =>
  fileURLToPath(new URL('..', import.meta.url));

/**
 * This package's files that `generate()` takes as `packageFiles`.
 *
 * @param root - The package's root; defaults to this installed package.
 * @returns `package.json` and the files under `assets/`, `plugin/` and
 *   `skills/`, by path inside the package.
 */
export const readPackageFiles = async (
  root: string = packageRoot(),
): Promise<FileTree> => {
  const trees = await Promise.all(
    PACKAGE_FOLDERS.map(async (folder) =>
      prefixed(await readTree(join(root, folder)), folder),
    ),
  );
  const pkg = new Uint8Array(await readFile(join(root, 'package.json')));
  return Object.assign({ 'package.json': pkg }, ...trees) as FileTree;
};
