/**
 * The per-file lock of the write path, keyed on the file's real path (Decisions 104, 112): a write through a link and a write to its target exclude each other, and the path as spelt is locked with it, so folder operations on either spelling still wait. The real path is resolved again under the lock; if a link changed while the lock was awaited, the lock is taken again on the new one. Reads the file system.
 *
 * @packageDocumentation
 */

import path from 'node:path';

import { Conflict } from '../api/errors.js';
import { realPathOfNearest } from '../auth/resolvedScope.js';
import { withFileLocks } from './lockManager.js';

/** How often the lock is taken again when the real path keeps changing. */
const ATTEMPTS = 3;

/**
 * Run `fn` holding the lock of a file's real path and of the path as
 * spelt. Not re-entrant: `fn` must not take another path lock.
 *
 * @param filePath - The file, as the request resolved it.
 * @param fn - The work, given the real path to read and write.
 * @returns Its result.
 * @throws `SERVER_CONFLICT` (409) when the real path changed on every
 *   attempt; whatever `fn` throws.
 */
export async function withRealFileLock<T>(
  filePath: string,
  fn: (realPath: string) => Promise<T>,
): Promise<T> {
  const spelt = path.resolve(filePath);
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const real = realPathOfNearest(spelt);
    const paths = real === spelt ? [spelt] : [spelt, real];
    const done = await withFileLocks(paths, async () =>
      realPathOfNearest(spelt) === real ? { result: await fn(real) } : null,
    );
    if (done) return done.result;
  }
  throw new Conflict(
    'The path kept changing where it leads while the write waited, so nothing was written; try again',
  );
}
