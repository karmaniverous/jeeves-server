/**
 * The preview of a file or folder operation and its confirmation rule (Decision 44): `dryRun` answers the preview as data (`{ dryRun: true, paths, entries, bytes, crossDrive }`); a delete, move or rename without `userConfirmed: true` changes nothing and fails with 428 `SERVER_CONFIRMATION_REQUIRED`, whose message says nothing was done, what would happen (paths, entry count, size, broken share links, a cross-drive copy) and the next step. Pure.
 *
 * @packageDocumentation
 */

import type { PathOperationPreview } from '@karmaniverous/jeeves-server-core';

import { capArg, ConfirmationRequired } from '../../api/errors.js';
import type { Tree } from '../../services/pathTree.js';
import { formatSize } from '../../util/formatters.js';

/** The destructive operations, which need `userConfirmed`. */
export type ConfirmedOperation = 'delete' | 'move' | 'rename';

/** Past tense of each operation, for "Nothing was …". */
const DONE: Record<ConfirmedOperation, string> = {
  delete: 'deleted',
  move: 'moved',
  rename: 'renamed',
};

/**
 * The preview of an operation on a tree.
 *
 * @param tree - The source tree.
 * @param paths - Browse paths: the source, then the destination if any.
 * @param crossDrive - True when a move would copy, then delete.
 * @returns The preview.
 */
export const previewOf = (
  tree: Tree,
  paths: string[],
  crossDrive = false,
): PathOperationPreview => ({
  dryRun: true,
  paths,
  entries: tree.entries.length,
  bytes: tree.bytes,
  crossDrive,
});

/**
 * The 428 message: nothing was done, what would happen, what to do next.
 *
 * @param operation - The operation.
 * @param preview - Its preview.
 * @returns The message.
 */
export function confirmationMessage(
  operation: ConfirmedOperation,
  preview: PathOperationPreview,
): string {
  const [from, to] = preview.paths.map(capArg);
  const what = `${String(preview.entries)} ${preview.entries === 1 ? 'entry' : 'entries'}, ${formatSize(preview.bytes)}`;
  const action =
    operation === 'delete'
      ? `Would delete ${from} (${what}). It may not be recoverable.`
      : `Would ${operation} ${from} to ${to} (${what}).`;
  const crossDrive = preview.crossDrive
    ? ' The move crosses drives: every byte is copied, then the source is deleted, which takes longer.'
    : '';
  return (
    `Nothing was ${DONE[operation]}. ${action} Share links to ${from} would stop working.` +
    `${crossDrive} Ask the user, then call again with userConfirmed: true.`
  );
}

/**
 * Answer the preview, or refuse an unconfirmed destructive operation.
 *
 * @param body - The request body's flags.
 * @param operation - The operation; `copy` needs no confirmation.
 * @param preview - Its preview.
 * @returns The preview when `dryRun` asked for it (it wins over
 *   `userConfirmed`), else null: go ahead.
 * @throws `SERVER_CONFIRMATION_REQUIRED` (428) for a delete, move or
 *   rename without `userConfirmed: true`.
 */
export function previewOrConfirm(
  body: { dryRun?: boolean; userConfirmed?: boolean },
  operation: ConfirmedOperation | 'copy',
  preview: PathOperationPreview,
): PathOperationPreview | null {
  if (body.dryRun === true) return preview;
  if (operation !== 'copy' && body.userConfirmed !== true)
    throw new ConfirmationRequired(confirmationMessage(operation, preview));
  return null;
}
