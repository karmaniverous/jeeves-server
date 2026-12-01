/**
 * Copy a scanned tree to a new path without ever showing half of it (Decisions 55, 67): everything is written into a hidden temporary sibling, `.<name>.jeeves-tmp-<id>`, which is renamed into place in one step; on any failure the temporary copy is removed and nothing else has changed. Files are copied byte for byte, folders made, links recreated as links to the targets the caller resolved. Writes the file system.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

import { NotConfigured } from '../api/errors.js';
import type { Tree, TreeEntry } from './pathTree.js';
import { scanTree } from './pathTree.js';
import { deleteTree } from './treeDelete.js';

/** A link to recreate: its target path and, on Windows, its link type. */
export interface LinkTarget {
  /** The target the new link points at. */
  target: string;
  /** `junction` for a folder on Windows, `file` otherwise. */
  type: 'file' | 'junction';
}

/**
 * The temporary sibling a copy to `target` is built in (Decision 67).
 *
 * @param target - The copy's final path.
 * @returns `.<name>.jeeves-tmp-<id>` beside it.
 */
export function tempSiblingOf(target: string): string {
  const id = crypto.randomBytes(6).toString('hex');
  return path.join(
    path.dirname(target),
    `.${path.basename(target)}.jeeves-tmp-${id}`,
  );
}

/**
 * Write one entry of the copy.
 *
 * @param entry - The source entry.
 * @param to - Its path in the temporary copy.
 * @param linkTarget - How to recreate a link.
 */
async function copyEntry(
  entry: TreeEntry,
  to: string,
  linkTarget: (entry: TreeEntry) => LinkTarget,
): Promise<void> {
  if (entry.kind === 'folder') return fsp.mkdir(to);
  if (entry.kind === 'file')
    return fsp.copyFile(entry.fsPath, to, fs.constants.COPYFILE_EXCL);
  const { target, type } = linkTarget(entry);
  return fsp.symlink(target, to, type).catch((error: unknown) => {
    // Windows makes file links only with Developer Mode or the privilege.
    if ((error as NodeJS.ErrnoException).code === 'EPERM')
      throw new NotConfigured(
        'This server cannot create file links (on Windows: Developer Mode or the symbolic link privilege), so a tree holding one cannot be copied',
      );
    throw error;
  });
}

/**
 * Remove a temporary copy, whatever it holds by now.
 *
 * @param temp - The temporary path.
 */
async function removeTemp(temp: string): Promise<void> {
  const tree = await scanTree(temp).catch(() => null);
  if (tree) await deleteTree(tree);
}

/**
 * Copy a tree to `target` through a temporary sibling.
 *
 * @param tree - The source, as scanned.
 * @param target - The final path (it must not exist).
 * @param linkTarget - How to recreate each link.
 * @throws The failure, after the temporary copy is removed.
 */
export async function copyTree(
  tree: Tree,
  target: string,
  linkTarget: (entry: TreeEntry) => LinkTarget,
): Promise<void> {
  const temp = tempSiblingOf(target);
  try {
    for (const entry of tree.entries)
      await copyEntry(entry, path.join(temp, entry.relative), linkTarget);
    await fsp.rename(temp, target);
  } catch (error) {
    await removeTemp(temp).catch(() => undefined);
    throw error;
  }
}
