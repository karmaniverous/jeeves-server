/**
 * In-process path locks for server-side writes (Decision 39, "Locks"): a file lock is exclusive on the file, a tree lock is exclusive on a folder and everything beneath it, and either first takes a shared lock on every folder above. Keys are normalised paths (`pathKey`), taken in sorted order. Changes made outside the server are not covered.
 *
 * @packageDocumentation
 */

import { acquire, type LockMode, release } from './keyedLock.js';
import { ancestorKeys, pathKey } from './pathKey.js';

/**
 * The keys to hold for exclusive locks on `paths`, sorted: each path
 * exclusive, each folder above it shared (exclusive when it is also one
 * of `paths`).
 */
function lockPlan(paths: readonly string[]): [string, LockMode][] {
  const modes = new Map<string, LockMode>();
  for (const fsPath of paths) {
    const key = pathKey(fsPath);
    modes.set(key, 'exclusive');
    for (const ancestor of ancestorKeys(key))
      if (!modes.has(ancestor)) modes.set(ancestor, 'shared');
  }
  // One order for every caller, so two callers never wait on each other
  // in a cycle. Keys are distinct, so no two compare equal.
  return [...modes].sort(([a], [b]) => (a < b ? -1 : 1));
}

/**
 * Run `fn` holding exclusive locks on `paths` (and their ancestors
 * shared). Not re-entrant: `fn` must not take another path lock, or it can
 * wait for itself (on the same path, or behind a tree lock queued on a
 * shared ancestor). Take every path an operation needs in one call.
 */
async function withPathLocks<T>(
  paths: readonly string[],
  fn: () => Promise<T>,
): Promise<T> {
  const plan = lockPlan(paths);
  for (const [key, mode] of plan) await acquire(key, mode);
  try {
    return await fn();
  } finally {
    for (const [key, mode] of plan) release(key, mode);
  }
}

/**
 * Run `fn` holding the lock of one file (Decision 15): no other file lock
 * on the same file under any spelling with the same `pathKey` (any case on
 * Windows, `.` and `..` anywhere), and no tree lock on a folder above
 * it runs meanwhile. File locks on different files of one folder run side
 * by side. Not re-entrant: `fn` must not take another path lock.
 *
 * @param filePath - The file's path.
 * @param fn - The work.
 * @returns Its result.
 */
export function withFileLock<T>(
  filePath: string,
  fn: () => Promise<T>,
): Promise<T> {
  return withPathLocks([filePath], fn);
}

/**
 * {@link withFileLock} for several spellings of one file (its path as
 * spelt and its real path, `realFileLock.ts`): every one is locked, in one
 * order for every caller. Not re-entrant.
 *
 * @param filePaths - The file's paths.
 * @param fn - The work.
 * @returns Its result.
 */
export function withFileLocks<T>(
  filePaths: readonly string[],
  fn: () => Promise<T>,
): Promise<T> {
  return withPathLocks(filePaths, fn);
}

/**
 * Run `fn` holding tree locks on folders (or files) a folder operation
 * changes: its source, and for a copy or move its destination. It waits
 * for every lock already held or requested on, above or beneath them, and
 * locks requested later wait for it. Not re-entrant: `fn` must not take
 * another path lock, so name every path in one call.
 *
 * @param paths - The paths the operation changes.
 * @param fn - The work.
 * @returns Its result.
 */
export function withTreeLock<T>(
  paths: readonly string[],
  fn: () => Promise<T>,
): Promise<T> {
  return withPathLocks(paths, fn);
}
