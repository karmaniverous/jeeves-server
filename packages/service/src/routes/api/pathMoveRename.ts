/**
 * Move and rename routes (Decisions 39, 44, 55): `pathMove` (POST /api/move/*: into a destination folder, one `rename` on one filesystem, else copy through a temporary sibling, then delete the source, 500 `SERVER_INCOMPLETE` when the source can't all be removed) and `pathRename` (POST /api/rename/*: a new name in the same folder, with move's link checks; a change of letter case only goes through a temporary name, `services/caseRename.ts`; its own name is 409, nothing would change). Both need `userConfirmed`, never overwrite, take their locks in one tree-lock call, drop listing caches and log their event. Writes the file system.
 *
 * @packageDocumentation
 */

import fsp from 'node:fs/promises';
import path from 'node:path';

import { capArg, Conflict, Incomplete } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { isCaseOnlyRename, renameViaTemp } from '../../services/caseRename.js';
import { logDoneEvent } from '../../services/doneEvents.js';
import {
  type Tree,
  type TreeEntry,
  withoutTempSiblings,
} from '../../services/pathTree.js';
import { copyTree, type LinkTarget } from '../../services/treeCopy.js';
import { deleteTree, TreeDeleteError } from '../../services/treeDelete.js';
import { withTreeLock } from '../../util/lockManager.js';
import {
  type OperationContext,
  operationContext,
  type OperationPath,
  refuseResolved,
  requireAbsent,
  routeTarget,
  sourceTree,
  targetIn,
} from './pathOperationContext.js';
import {
  changed,
  incompleteMessage,
  leftUrls,
  requireCopySize,
} from './pathOperationOutcome.js';
import { previewOf, previewOrConfirm } from './pathOperationPreview.js';
import { checkTransfer, transferTarget } from './pathTransfer.js';
import {
  linkTargets,
  requireLinksFrom,
  requireTreeInScope,
} from './pathTreeChecks.js';

/** What a move needs once it is confirmed. */
interface MovePlan {
  ctx: OperationContext;
  tree: Tree;
  source: OperationPath;
  target: OperationPath;
  links: (entry: TreeEntry) => LinkTarget;
  crossDrive: boolean;
}

/**
 * Move across drives: copy (complete, or nothing), then delete the source.
 *
 * @param plan - The move.
 * @throws `SERVER_INCOMPLETE` (500) when the source can't all be removed;
 *   the destination is then complete.
 */
async function copyThenDelete(plan: MovePlan): Promise<void> {
  const { ctx, tree, source, target } = plan;
  requireCopySize(tree);
  // The copy leaves temporary siblings behind; the delete removes them.
  await copyTree(withoutTempSiblings(tree), target.fsPath, plan.links);
  try {
    await deleteTree(tree);
  } catch (error) {
    if (!(error instanceof TreeDeleteError)) throw error;
    changed([source, target], tree);
    const left = leftUrls(source, error.left);
    logDoneEvent({
      kind: 'path_moved',
      actor: ctx.actor,
      paths: [source.url, target.url],
      entries: tree.entries.length,
      userConfirmed: true,
      left,
    });
    throw new Incomplete(
      incompleteMessage(
        `Copied ${source.url} to ${target.url}: the destination is complete, but the source could not all be removed.`,
        left,
      ),
    );
  }
}

/**
 * Move a tree: one `rename` on one filesystem, copy then delete across
 * drives (also when `rename` finds it crosses them).
 *
 * @param plan - The move.
 */
async function moveTree(plan: MovePlan): Promise<void> {
  if (!plan.crossDrive)
    try {
      await fsp.rename(plan.source.fsPath, plan.target.fsPath);
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error;
    }
  await copyThenDelete(plan);
}

/**
 * True when a rename only changes the letter case of the entry.
 *
 * @param source - The source.
 * @param target - The new path.
 * @param tree - The source tree.
 * @returns Whether it does.
 */
async function caseOnly(
  source: OperationPath,
  target: OperationPath,
  tree: Tree,
): Promise<boolean> {
  const existing = await fsp.lstat(target.fsPath).catch(() => null);
  const names = await fsp.readdir(path.dirname(target.fsPath));
  return isCaseOnlyRename(
    source.fsPath,
    target.fsPath,
    tree.stats,
    existing,
    names,
  );
}

/** `pathMove` and `pathRename`. */
export const pathMoveRenameHandlers: HandlersFor<'pathMove' | 'pathRename'> = {
  pathMove: async ({ params, body }, request) => {
    const ctx = operationContext(request);
    const source = routeTarget(ctx, params['*'], true, 'destructive');
    const target = transferTarget(ctx, source, body);
    return withTreeLock([source.fsPath, target.fsPath], async () => {
      const { tree, links } = await checkTransfer(ctx, source, target);
      const folder = await fsp.stat(path.dirname(target.fsPath));
      const crossDrive = folder.dev !== tree.stats.dev;
      if (crossDrive) requireCopySize(tree);
      // One rename keeps relative links as written: check them from there.
      // (A copy across drives recreates them by their current targets.)
      else await requireLinksFrom(ctx, tree, source, target);
      const preview = previewOrConfirm(
        body,
        'move',
        previewOf(tree, [source.url, target.url], crossDrive),
      );
      if (preview) return ok(preview);
      await moveTree({ ctx, tree, source, target, links, crossDrive });
      changed([source, target], tree);
      logDoneEvent({
        kind: 'path_moved',
        actor: ctx.actor,
        paths: [source.url, target.url],
        entries: tree.entries.length,
        userConfirmed: true,
      });
      return ok({
        moved: tree.entries.length,
        from: source.url,
        to: target.url,
      });
    });
  },
  pathRename: async ({ params, body }, request) => {
    const ctx = operationContext(request);
    const source = routeTarget(ctx, params['*'], true, 'destructive');
    const folderUrl = source.url.slice(0, source.url.lastIndexOf('/'));
    const target = targetIn(ctx, folderUrl, body.name, 'destructive');
    return withTreeLock([source.fsPath, target.fsPath], async () => {
      refuseResolved(ctx, source, true);
      refuseResolved(ctx, target, true);
      const tree = await sourceTree(source);
      if (target.fsPath === source.fsPath)
        throw new Conflict(
          capArg(`${source.url} already has that name: nothing would change`),
        );
      const onlyCase = await caseOnly(source, target, tree);
      if (!onlyCase) await requireAbsent(target);
      requireTreeInScope(ctx, tree, source, target);
      // A move's link checks (T30, #351 finding 11): every link in the tree
      // leads inside the roots and the scopes now, and still does from its
      // new place. A rename keeps the folder and depth, so the second check
      // refuses nothing the first lets through today; it stays so rename and
      // move run the same checks, as the spec asks.
      await linkTargets(ctx, tree, source, target);
      await requireLinksFrom(ctx, tree, source, target);
      const preview = previewOrConfirm(
        body,
        'rename',
        previewOf(tree, [source.url, target.url]),
      );
      if (preview) return ok(preview);
      if (onlyCase) await renameViaTemp(source.fsPath, target.fsPath);
      else await fsp.rename(source.fsPath, target.fsPath);
      changed([source, target], tree);
      logDoneEvent({
        kind: 'path_renamed',
        actor: ctx.actor,
        paths: [source.url, target.url],
        entries: tree.entries.length,
        userConfirmed: true,
      });
      return ok({
        renamed: tree.entries.length,
        from: source.url,
        to: target.url,
      });
    });
  },
};
