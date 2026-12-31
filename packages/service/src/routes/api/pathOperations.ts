/**
 * Delete and copy routes (Decisions 39, 44, 55): `pathDelete` (POST /api/delete/*: a file, or a folder and everything in it, depth-first, links removed and never followed) and `pathCopy` (POST /api/copy/*: into a destination folder through a hidden temporary sibling renamed into place, never overwriting). Each takes its locks in one tree-lock call and checks everything under it, answers the `dryRun` preview, needs `userConfirmed` to delete, drops listing caches and logs its event. Writes the file system.
 *
 * @packageDocumentation
 */

import { Incomplete } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { logDoneEvent } from '../../services/doneEvents.js';
import { copyTree } from '../../services/treeCopy.js';
import { deleteTree, TreeDeleteError } from '../../services/treeDelete.js';
import { withTreeLock } from '../../util/lockManager.js';
import {
  operationContext,
  refuseResolved,
  routeTarget,
  sourceTree,
} from './pathOperationContext.js';
import {
  changed,
  incompleteMessage,
  leftUrls,
  namedPaths,
  requireCopySize,
} from './pathOperationOutcome.js';
import { previewOf, previewOrConfirm } from './pathOperationPreview.js';
import { checkTransfer, transferTarget } from './pathTransfer.js';
import { requireTreeInScope } from './pathTreeChecks.js';

/** `pathDelete` and `pathCopy`. */
export const pathOperationHandlers: HandlersFor<'pathDelete' | 'pathCopy'> = {
  pathDelete: async ({ params, body }, request) => {
    const ctx = operationContext(request);
    const source = routeTarget(ctx, params['*'], true, 'destructive');
    return withTreeLock([source.fsPath], async () => {
      refuseResolved(ctx, source, true);
      const tree = await sourceTree(source);
      requireTreeInScope(ctx, tree, source);
      const preview = previewOrConfirm(
        body,
        'delete',
        previewOf(tree, [source.url]),
      );
      if (preview) return ok(preview);
      const event = {
        kind: 'path_deleted' as const,
        actor: ctx.actor,
        paths: [source.url],
        entries: tree.entries.length,
        userConfirmed: true,
      };
      try {
        await deleteTree(tree);
      } catch (error) {
        if (!(error instanceof TreeDeleteError)) throw error;
        changed([source], tree);
        const left = leftUrls(source, error.left);
        logDoneEvent({ ...event, entries: error.removed.length, left });
        const removed = leftUrls(source, error.removed);
        const listed = removed.length ? `: ${namedPaths(removed)}` : '';
        throw new Incomplete(
          incompleteMessage(
            `Deleted ${String(removed.length)} of ${String(tree.entries.length)} entries of ${source.url}${listed}.`,
            left,
          ),
        );
      }
      changed([source], tree);
      logDoneEvent(event);
      return ok({ deleted: tree.entries.length, paths: [source.url] });
    });
  },
  pathCopy: async ({ params, body }, request) => {
    const ctx = operationContext(request);
    const source = routeTarget(ctx, params['*'], true, 'read');
    const target = transferTarget(ctx, source, body);
    return withTreeLock([source.fsPath, target.fsPath], async () => {
      const { tree, links } = await checkTransfer(ctx, source, target, true);
      requireCopySize(tree);
      const preview = previewOrConfirm(
        body,
        'copy',
        previewOf(tree, [source.url, target.url]),
      );
      if (preview) return ok(preview);
      await copyTree(tree, target.fsPath, links);
      changed([target]);
      logDoneEvent({
        kind: 'path_copied',
        actor: ctx.actor,
        paths: [source.url, target.url],
        entries: tree.entries.length,
      });
      return ok({
        copied: tree.entries.length,
        from: source.url,
        to: target.url,
      });
    });
  },
};
