/**
 * A file or folder as a tree of entries, read without following links (next-file-operations.md, Links inside trees): every folder, file and link beneath a path, parents before children, with each file's size. A symbolic link or junction is one `link` entry, never descended into. A copy leaves out the server's temporary siblings and what they hold ({@link withoutTempSiblings}, Decision 118). Reads the file system.
 *
 * @packageDocumentation
 */

import type { Stats } from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

import { hasTempSiblingName } from '../util/tempSibling.js';

/** What an entry is, links never followed. */
export type TreeEntryKind = 'file' | 'folder' | 'link';

/** One entry of a tree. */
export interface TreeEntry {
  /** Absolute path. */
  fsPath: string;
  /** Path relative to the tree's top (`''` for the top itself). */
  relative: string;
  /** Kind. */
  kind: TreeEntryKind;
  /** Size in bytes (files; 0 otherwise). */
  size: number;
}

/** A scanned tree. */
export interface Tree {
  /** Every entry, parents before children; the top first. */
  entries: TreeEntry[];
  /** Total size of the files. */
  bytes: number;
  /** The top entry's stats (device, inode). */
  stats: Stats;
}

/**
 * The kind of an entry from its `lstat`.
 *
 * @param stats - Its stats.
 * @returns The kind.
 */
const kindOf = (stats: Stats): TreeEntryKind =>
  stats.isSymbolicLink() ? 'link' : stats.isDirectory() ? 'folder' : 'file';

/**
 * Scan a file or folder.
 *
 * @param top - The path (it must exist).
 * @returns The tree.
 * @throws The `lstat` or `readdir` error (`ENOENT` when it is missing).
 */
export async function scanTree(top: string): Promise<Tree> {
  const stats = await fsp.lstat(top);
  const entries: TreeEntry[] = [];
  let bytes = 0;
  const visit = async (fsPath: string, relative: string, st: Stats) => {
    const kind = kindOf(st);
    const size = kind === 'file' ? st.size : 0;
    bytes += size;
    entries.push({ fsPath, relative, kind, size });
    if (kind !== 'folder') return;
    for (const name of (await fsp.readdir(fsPath)).sort()) {
      const child = path.join(fsPath, name);
      await visit(
        child,
        relative ? path.join(relative, name) : name,
        await fsp.lstat(child),
      );
    }
  };
  await visit(top, '', stats);
  return { entries, bytes, stats };
}

/**
 * A tree without the temporary siblings beneath its top, and without what
 * a copy's temporary folder holds: what a copy of it carries (Decision 118).
 * The top itself is kept, whatever its name.
 *
 * @param tree - A scanned tree.
 * @returns The tree to copy, with the size of what is left.
 */
export function withoutTempSiblings(tree: Tree): Tree {
  const entries = tree.entries.filter(
    (entry) => !hasTempSiblingName(entry.relative),
  );
  const bytes = entries.reduce((sum, entry) => sum + entry.size, 0);
  return { ...tree, entries, bytes };
}
