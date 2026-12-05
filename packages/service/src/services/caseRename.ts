/**
 * Renames that change only the letter case of a name (next-file-operations.md, No overwrite): on a case-insensitive filesystem the new spelling already "exists" as the entry itself, so such a rename is told apart from a real conflict: the same folder, the same file found at the new path, and the folder not listing the new spelling (a hard link or a case-sensitive sibling would be listed; the same spelling is listed too) and goes through a temporary name, renamed back if the second step fails. Writes the file system.
 *
 * @packageDocumentation
 */

import fsp from 'node:fs/promises';
import path from 'node:path';

import { claimTempSibling } from '../util/tempSibling.js';

/** A file's identity, as `lstat` reports it. */
interface FileId {
  dev: number;
  ino: number;
}

/**
 * True when renaming `source` to `target` changes only the letter case of
 * one entry. Pure.
 *
 * @param source - The entry's path.
 * @param target - The new path.
 * @param sourceId - The entry's identity.
 * @param targetId - The identity `lstat` finds at the new path, if any.
 * @param names - The names the folder lists.
 * @returns Whether it does.
 */
export function isCaseOnlyRename(
  source: string,
  target: string,
  sourceId: FileId,
  targetId: FileId | null,
  names: readonly string[],
): boolean {
  const name = path.basename(target);
  return (
    path.dirname(target) === path.dirname(source) &&
    targetId !== null &&
    targetId.dev === sourceId.dev &&
    targetId.ino === sourceId.ino &&
    !names.includes(name)
  );
}

/**
 * Rename through a temporary name, renaming back when the second step
 * fails.
 *
 * @param from - The source path.
 * @param to - The new path.
 * @throws The second step's failure, after the entry is renamed back.
 */
export async function renameViaTemp(from: string, to: string): Promise<void> {
  // Claimed for the two steps: the entry keeps its old modification time
  // under the temporary name, which the orphan sweep must never take for
  // a leftover.
  const claim = claimTempSibling(to);
  const temp = claim.path;
  try {
    await fsp.rename(from, temp);
    try {
      await fsp.rename(temp, to);
    } catch (error) {
      await fsp.rename(temp, from).catch(() => undefined);
      throw error;
    }
  } finally {
    claim.release();
  }
}
