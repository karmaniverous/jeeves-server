/**
 * What a file or folder operation does once it has changed something: drop the listing caches of every folder it touched (T12c), refuse a copy over `files.copyMaxMb` (413), and word the 500 `SERVER_INCOMPLETE` message of a delete that stopped part-way, listing what is left (Decision 55). Pure apart from the listing cache.
 *
 * @packageDocumentation
 */

import { capArg, TooLarge } from '../../api/errors.js';
import { getConfig } from '../../config/index.js';
import { invalidateListing } from '../../services/listingDetails.js';
import type { Tree, TreeEntry } from '../../services/pathTree.js';
import type { OperationPath } from './pathOperationContext.js';
import { entryUrl } from './pathTreeChecks.js';

/** How many paths an incomplete-operation message names. */
const LISTED = 10;

/**
 * Drop the listing caches of the folders an operation changed: each path
 * and its folder, and every folder of a tree that moved or went.
 *
 * @param paths - Each path it created, removed or changed.
 * @param tree - The source tree, when it moved or went.
 */
export function changed(paths: OperationPath[], tree?: Tree): void {
  for (const p of paths) invalidateListing(p.fsPath);
  for (const entry of tree?.entries ?? [])
    if (entry.kind === 'folder') invalidateListing(entry.fsPath);
}

/**
 * Refuse a copy (or cross-drive move) larger than `files.copyMaxMb`.
 *
 * @param tree - The source tree.
 * @throws `SERVER_TOO_LARGE` (413).
 */
export function requireCopySize(tree: Tree): void {
  const maxMb = getConfig().files.copyMaxMb;
  if (tree.bytes > maxMb * 1024 * 1024)
    throw new TooLarge(
      `Copying ${(tree.bytes / 1024 / 1024).toFixed(1)} MB is over the ${String(maxMb)} MB limit (files.copyMaxMb)`,
    );
}

/**
 * The browse paths of the entries an operation left behind.
 *
 * @param top - The source.
 * @param left - The entries still there.
 * @returns Their browse paths.
 */
export const leftUrls = (top: OperationPath, left: TreeEntry[]): string[] =>
  left.map((entry) => entryUrl(top.url, entry));

/**
 * Up to ten browse paths, then how many more.
 *
 * @param urls - The paths.
 * @returns E.g. `/j/a, /j/b and 3 more`.
 */
export function namedPaths(urls: string[]): string {
  const named = urls.slice(0, LISTED).map(capArg).join(', ');
  return urls.length > LISTED
    ? `${named} and ${String(urls.length - LISTED)} more`
    : named;
}

/**
 * The message of an operation that stopped part-way.
 *
 * @param done - What was done, as a sentence.
 * @param left - Browse paths still at the source.
 * @returns The message, naming up to ten paths.
 */
export function incompleteMessage(done: string, left: string[]): string {
  return `${done} ${String(left.length)} ${left.length === 1 ? 'entry is' : 'entries are'} left: ${namedPaths(left)}.`;
}
