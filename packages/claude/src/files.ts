/**
 * Reads file trees from disk for `generate()` and `generateAdmin()`: this package's own files (`package.json`, `assets/`, `plugin/`, `skills/`, and the built hook scripts), an installed jeeves-tools, and any folder, such as the host's `skills/general/`. Node file system reads only.
 *
 * @packageDocumentation
 */

import { existsSync, readFileSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { type FileTree, prefixed } from './generate/tree.js';

/** The folders of this package that `generate()` reads. */
const PACKAGE_FOLDERS = ['assets', 'plugin', 'skills'] as const;

/** Where the build writes the instance plugin's hook scripts. */
export const HOOK_SCRIPTS_DIR = 'dist/plugin-hooks';

/** Where the build writes `jeeves-skills`' hook scripts. */
export const SKILLS_HOOK_SCRIPTS_DIR = 'dist/skills-hooks';

/** Where the build writes `jeeves-admin`'s hook script. */
export const ADMIN_HOOK_SCRIPTS_DIR = 'dist/admin-hooks';

/** Each build folder of hook scripts, and the plugin `hooks/` it goes to among the package files. */
const HOOK_SCRIPTS = [
  [HOOK_SCRIPTS_DIR, 'plugin/instance/hooks'],
  [SKILLS_HOOK_SCRIPTS_DIR, 'plugin/jeeves-skills/hooks'],
  [ADMIN_HOOK_SCRIPTS_DIR, 'plugin/jeeves-admin/hooks'],
] as const;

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

/** The files npm publishes from a package's root, besides its `files`. */
const PUBLISHED_ROOT_FILES =
  /^(?:package\.json|(?:readme|licen[cs]e)(?:\.\w+)?)$/i;

/**
 * An installed package's own files, as `generateAdmin()` takes jeeves-tools'
 * (`toolsFiles`): what npm publishes of it (`package.json`, the README and
 * licence, and `dist/`). Anything else in the folder stays out, since a source
 * checkout there also holds private files (`.env.local`, local settings).
 *
 * @param root - The package's root folder.
 * @returns Its files, by path inside it.
 */
export const readToolsFiles = async (root: string): Promise<FileTree> => {
  const entries = (await readdir(root, { withFileTypes: true })).filter(
    (entry) =>
      entry.isDirectory()
        ? entry.name === 'dist'
        : PUBLISHED_ROOT_FILES.test(entry.name),
  );
  const trees = await Promise.all(
    entries.map(async (entry): Promise<FileTree> => {
      const path = join(root, entry.name);
      if (entry.isDirectory())
        return prefixed(await readTree(path), entry.name);
      return entry.isFile()
        ? { [entry.name]: new Uint8Array(await readFile(path)) }
        : {};
    }),
  );
  return Object.assign({}, ...trees) as FileTree;
};

/** This package's name, which marks its root. */
const PACKAGE_NAME = '@karmaniverous/jeeves-server-claude';

/**
 * The nearest folder at or above `start` whose `package.json` is this
 * package's, wherever the bundler put the calling module.
 *
 * @param start - The folder to start from.
 * @returns The absolute path.
 * @throws Error when no such folder is found.
 */
export const findPackageRoot = (start: string): string => {
  for (let dir = start; ;) {
    const manifest = join(dir, 'package.json');
    if (
      existsSync(manifest) &&
      (JSON.parse(readFileSync(manifest, 'utf8')) as { name?: unknown })
        .name === PACKAGE_NAME
    )
      return dir;
    const parent = dirname(dir);
    if (parent === dir)
      throw new Error(`No ${PACKAGE_NAME} package.json above ${start}.`);
    dir = parent;
  }
};

/**
 * This installed package's root.
 *
 * @returns The absolute path.
 */
export const packageRoot = (): string =>
  findPackageRoot(dirname(fileURLToPath(import.meta.url)));

/**
 * This package's source files that `generate()` reads: everything but the
 * built hook scripts.
 *
 * @param root - The package's root; defaults to this installed package.
 * @returns `package.json` and the files under `assets/`, `plugin/` and
 *   `skills/`, by path inside the package.
 */
export const readSourceFiles = async (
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

/**
 * The built hook scripts, each placed in its plugin's `hooks/`.
 *
 * @param root - The package's root; defaults to this installed package.
 * @returns The scripts, by path among the package files.
 * @throws Error when the package wasn't built.
 */
export const readHookScripts = async (
  root: string = packageRoot(),
): Promise<FileTree> => {
  const trees = await Promise.all(
    HOOK_SCRIPTS.map(async ([built, placed]) => {
      const dir = join(root, built);
      if (!existsSync(dir))
        throw new Error(
          `No hook scripts in ${dir}: build the package first (npm run build).`,
        );
      return prefixed(await readTree(dir), placed);
    }),
  );
  return Object.assign({}, ...trees) as FileTree;
};

/**
 * This package's files that `generate()` takes as `packageFiles`.
 *
 * @param root - The package's root; defaults to this installed package.
 * @returns `package.json`, the files under `assets/`, `plugin/` and
 *   `skills/`, and the built hook scripts under
 *   `plugin/instance/hooks/`, `plugin/jeeves-skills/hooks/` and
 *   `plugin/jeeves-admin/hooks/`, by path inside the package.
 * @throws Error when the package wasn't built.
 */
export const readPackageFiles = async (
  root: string = packageRoot(),
): Promise<FileTree> => ({
  ...(await readSourceFiles(root)),
  ...(await readHookScripts(root)),
});
