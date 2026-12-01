/**
 * Remove a scanned tree depth-first, never following links (a link or junction is removed, never its target), and report what went and what is left when it stops part-way (Decision 55). Writes the file system.
 *
 * @packageDocumentation
 */

import fsp from 'node:fs/promises';

import type { Tree, TreeEntry } from './pathTree.js';

/** A delete that stopped part-way. */
export class TreeDeleteError extends Error {
  /**
   * @param removed - Entries removed before it stopped.
   * @param left - Entries still there.
   * @param cause - The failure.
   */
  constructor(
    readonly removed: TreeEntry[],
    readonly left: TreeEntry[],
    cause: unknown,
  ) {
    super('Delete stopped part-way', { cause });
  }
}

/**
 * Remove one link. On Windows a junction or a folder link is a folder to
 * `unlink`, which refuses it, so it is removed as an (empty) folder.
 *
 * @param fsPath - The link.
 */
async function removeLink(fsPath: string): Promise<void> {
  try {
    await fsp.unlink(fsPath);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'EPERM' && code !== 'EISDIR') throw error;
    await fsp.rmdir(fsPath);
  }
}

/**
 * Remove one entry (a folder's children are already gone).
 *
 * @param entry - The entry.
 */
const removeEntry = (entry: TreeEntry): Promise<void> =>
  entry.kind === 'folder'
    ? fsp.rmdir(entry.fsPath)
    : entry.kind === 'link'
      ? removeLink(entry.fsPath)
      : fsp.unlink(entry.fsPath);

/**
 * True when an entry is still there.
 *
 * @param entry - The entry.
 * @returns Whether `lstat` finds it.
 */
const stillThere = (entry: TreeEntry): Promise<boolean> =>
  fsp.lstat(entry.fsPath).then(
    () => true,
    () => false,
  );

/**
 * Remove a tree, children before their folder.
 *
 * @param tree - The tree, as scanned.
 * @returns The entries removed.
 * @throws {@link TreeDeleteError} when an entry can't be removed.
 */
export async function deleteTree(tree: Tree): Promise<TreeEntry[]> {
  const removed: TreeEntry[] = [];
  try {
    for (const entry of [...tree.entries].reverse()) {
      await removeEntry(entry);
      removed.push(entry);
    }
    return removed;
  } catch (error) {
    const there = await Promise.all(tree.entries.map(stillThere));
    throw new TreeDeleteError(
      removed,
      tree.entries.filter((_, i) => there[i]),
      error,
    );
  }
}
