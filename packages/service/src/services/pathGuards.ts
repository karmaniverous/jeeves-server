/**
 * The paths file and folder operations refuse (next-file-operations.md, Refused), for every caller: a root itself, a `.git` folder or anything inside one, and the server's own config file, export cache and diagram cache, or (for a tree) a folder holding one of them or another root (403 `SERVER_FORBIDDEN`); a path that resolves outside the roots, through a link or a junction too (403 `SERVER_OUT_OF_SCOPE`); a copy or move into the source itself or below it (400 `SERVER_INVALID_PATH`). Reads the file system (real paths).
 *
 * @packageDocumentation
 */

import path from 'node:path';

import { Forbidden, InvalidPath, OutOfScope } from '../api/errors.js';
import { serverOwnPaths } from '../auth/mcpFence.js';
import { realPathOfNearest } from '../auth/resolvedScope.js';
import type { RuntimeConfig } from '../config/types.js';
import { keyWithin, pathKey } from '../util/pathKey.js';
import type { RootEntry } from '../util/platform.js';

/** What the guards check a path against. */
export interface PathGuards {
  /** The roots. */
  roots: RootEntry[];
  /** The built-in protected paths: the config file and both caches. */
  protectedPaths: { fsPath: string; folder: boolean }[];
}

/**
 * The guards of a config.
 *
 * @param config - Runtime config.
 * @param roots - Its roots.
 * @returns The guards.
 */
export const pathGuardsOf = (
  config: RuntimeConfig,
  roots: RootEntry[],
): PathGuards => ({
  roots,
  protectedPaths: serverOwnPaths(config).map(({ fsPath, kind }) => ({
    fsPath,
    folder: kind === 'folder',
  })),
});

/**
 * A path as given (resolved) and as it resolves on disk.
 *
 * @param fsPath - An absolute path (it may not exist).
 * @returns Both spellings' keys.
 */
const spellings = (fsPath: string): string[] => [
  ...new Set([pathKey(fsPath), pathKey(realPathOfNearest(fsPath))]),
];

/**
 * True when a key names a root's folder (configured or real).
 *
 * @param key - A path key.
 * @param roots - The roots.
 * @returns Whether it does.
 */
const isRoot = (key: string, roots: RootEntry[]): boolean =>
  roots.some((root) => spellings(root.fsPath).includes(key));

/**
 * True when a root's folder (configured or real) lies beneath a key.
 *
 * @param key - A path key.
 * @param roots - The roots.
 * @returns Whether one does.
 */
const holdsRoot = (key: string, roots: RootEntry[]): boolean =>
  roots.some((root) =>
    spellings(root.fsPath).some((rootKey) => keyWithin(rootKey, key)),
  );

/**
 * Refuse a path no operation may touch, or create.
 *
 * @param fsPath - The source, or the path to create or write.
 * @param guards - The guards.
 * @param tree - True when everything beneath the path changes too (delete,
 *   copy, move, rename, at the source and the target), so a protected path
 *   or a root below it is refused as well.
 * @throws `SERVER_FORBIDDEN` or `SERVER_OUT_OF_SCOPE` (403).
 */
export function refusePath(
  fsPath: string,
  guards: PathGuards,
  tree: boolean,
): void {
  const keys = spellings(fsPath);
  if (keys.some((key) => isRoot(key, guards.roots)))
    throw new Forbidden('A root cannot be changed');
  if (tree && keys.some((key) => holdsRoot(key, guards.roots)))
    throw new Forbidden('A folder holding a root cannot be changed');
  if (
    keys.some((key) =>
      key.split(path.sep).some((segment) => segment === '.git'),
    )
  )
    throw new Forbidden('.git folders cannot be changed');
  for (const p of guards.protectedPaths) {
    const protectedKey = pathKey(p.fsPath);
    const hit = keys.some(
      (key) =>
        key === protectedKey ||
        (p.folder && keyWithin(key, protectedKey)) ||
        (tree && keyWithin(protectedKey, key)),
    );
    if (hit) throw new Forbidden('The server’s own files cannot be changed');
  }
  if (!underARoot(realPathOfNearest(fsPath), guards.roots))
    throw new OutOfScope();
}

/**
 * True when a real path lies under a root's folder (configured or real),
 * so links and junctions that lead out of every root are caught.
 *
 * @param realPath - A real path.
 * @param roots - The roots.
 * @returns Whether a root holds it.
 */
export function underARoot(realPath: string, roots: RootEntry[]): boolean {
  const key = pathKey(realPath);
  return roots.some((root) =>
    spellings(root.fsPath).some((rootKey) => keyWithin(key, rootKey)),
  );
}

/**
 * Refuse a copy or move into its own source.
 *
 * @param source - The source path.
 * @param target - The destination path (the new entry's own path).
 * @throws `SERVER_INVALID_PATH` (400) when the target is the source or
 *   lies beneath it.
 */
export function refuseIntoItself(source: string, target: string): void {
  const sourceKeys = spellings(source);
  if (spellings(target).some((t) => sourceKeys.some((s) => keyWithin(t, s))))
    throw new InvalidPath('A folder cannot be copied or moved into itself');
}
