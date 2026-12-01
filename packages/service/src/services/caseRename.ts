/**
 * Renames that change only the letter case of a name (next-file-operations.md, No overwrite): on a case-insensitive filesystem the new spelling already "exists" as the entry itself, so such a rename is told apart from a real conflict (same folder, names equal but for case, the same file, and the folder not already listing the new spelling, which a hard link or a case-sensitive sibling would) and goes through a temporary name, renamed back if the second step fails. Writes the file system.
 *
 * @packageDocumentation
 */

import fsp from 'node:fs/promises';
import path from 'node:path';

import { tempSiblingOf } from './treeCopy.js';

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
    target !== source &&
    path.dirname(target) === path.dirname(source) &&
    name.toLowerCase() === path.basename(source).toLowerCase() &&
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
  const temp = tempSiblingOf(to);
  await fsp.rename(from, temp);
  try {
    await fsp.rename(temp, to);
  } catch (error) {
    await fsp.rename(temp, from).catch(() => undefined);
    throw error;
  }
}
