/**
 * The web UI's file and folder operations (Decision 39; next-file-operations.md, Web UI): browse-path arithmetic, the free names offered after a 409 ("name (copy)", "name (2)", …), what each operation's dialog says from its `dryRun` preview (what goes or moves, broken share links, re-indexing, a cross-drive copy), and where the browser goes once it is done. Pure.
 */

import type { PathOperationPreview } from '@karmaniverous/jeeves-server-core';

/** An operation on an existing entry. */
export type PathOperation = 'delete' | 'copy' | 'move' | 'rename';

/** The menu label and confirm-button label of each operation. */
export const OPERATION_LABELS: Record<PathOperation, string> = {
  delete: 'Delete',
  copy: 'Copy',
  move: 'Move',
  rename: 'Rename',
};

/**
 * A browse path without its leading and trailing slashes.
 *
 * @param path - The path.
 * @returns It, trimmed.
 */
const trim = (path: string): string => path.replace(/^\/+|\/+$/g, '');

/**
 * The folder holding an entry.
 *
 * @param path - The entry's browse path.
 * @returns Its folder's browse path (no leading slash; `''` at the top).
 */
export function parentOf(path: string): string {
  const trimmed = trim(path);
  const slash = trimmed.lastIndexOf('/');
  return slash < 0 ? '' : trimmed.slice(0, slash);
}

/**
 * An entry's name.
 *
 * @param path - Its browse path.
 * @returns The last segment.
 */
export const nameOf = (path: string): string =>
  trim(path).split('/').pop() ?? '';

/**
 * An entry in a folder.
 *
 * @param folder - The folder's browse path.
 * @param name - The entry's name.
 * @returns The entry's browse path (no leading slash).
 */
export const joinPath = (folder: string, name: string): string =>
  [trim(folder), name].filter(Boolean).join('/');

/**
 * Names to offer, in order, when a name is taken: `a (copy).md`, then
 * `a (2).md`, `a (3).md`, … (a folder or a dotfile keeps its whole name as
 * the stem).
 *
 * @param name - The taken name.
 * @param count - How many to give.
 * @returns The candidates.
 */
export function freeNameCandidates(name: string, count = 20): string[] {
  const dot = name.lastIndexOf('.');
  const [stem, ext] =
    dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  const names = [`${stem} (copy)${ext}`];
  for (let n = 2; names.length < count; n++)
    names.push(`${stem} (${String(n)})${ext}`);
  return names;
}

/**
 * Size in readable units.
 *
 * @param bytes - Bytes.
 * @returns E.g. `1.5 MB`.
 */
export function readableSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${unit === 0 ? String(value) : value.toFixed(1)} ${units[unit] ?? 'B'}`;
}

/**
 * What a dialog says an operation will do, from its preview
 * (next-file-operations.md, Side effects the dialogs state).
 *
 * @param operation - The operation.
 * @param preview - Its `dryRun` preview.
 * @returns The lines, in order.
 */
export function operationConsequences(
  operation: PathOperation,
  preview: PathOperationPreview,
): string[] {
  const [from, to] = preview.paths;
  const count = `${String(preview.entries)} ${preview.entries === 1 ? 'item' : 'items'} (${readableSize(preview.bytes)})`;
  const lines: string[] =
    operation === 'delete'
      ? [
          preview.entries === 1
            ? `${from ?? ''}: ${count}.`
            : `${from ?? ''} and everything in it: ${count}.`,
          'It may not be recoverable: deleted items cannot be restored from here.',
        ]
      : [`${from ?? ''} → ${to ?? ''}: ${count}.`];
  if (operation !== 'copy')
    lines.push(`Share links to ${from ?? ''} will stop working.`);
  lines.push(
    operation === 'delete'
      ? 'Search drops what goes, and metadata stored against it is lost.'
      : operation === 'copy'
        ? 'Search indexes the copy, which takes time for a large folder.'
        : 'Search re-indexes what moved, which takes time for a large folder; metadata stored against the old path is lost.',
  );
  if (preview.crossDrive)
    lines.push(
      'This move crosses drives: every byte is copied, then the source is deleted, which takes longer.',
    );
  return lines;
}

/**
 * Where the browser goes once an operation is done on the page of the
 * entry it changed: the new path after a move or rename, the folder after a
 * delete, nowhere after a copy (the page still exists).
 *
 * @param operation - The operation.
 * @param source - The entry's browse path.
 * @param target - Its new path (move, rename) or the copy's.
 * @returns The browse path to open, or null to stay.
 */
export function pathAfter(
  operation: PathOperation,
  source: string,
  target: string,
): string | null {
  if (operation === 'delete') return parentOf(source);
  if (operation === 'copy') return null;
  return trim(target);
}
