/**
 * Move and rename routes (Decisions 39, 44, 55): `pathMove` (POST /api/move/*: into a destination folder, one `rename` on one filesystem, else copy through a temporary sibling, then delete the source, 500 `SERVER_INCOMPLETE` when the source can't all be removed) and `pathRename` (POST /api/rename/*: a new name in the same folder; a change of letter case only goes through a temporary name). Both need `userConfirmed`, never overwrite, take their locks in one tree-lock call, drop listing caches and log their event. Writes the file system.
 *
 * @packageDocumentation
 */

import fsp from 'node:fs/promises';
import path from 'node:path';

import { Incomplete } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { logOperationEvent } from '../../services/operationEvents.js';
import { refuseIntoItself } from '../../services/pathGuards.js';
import type { Tree, TreeEntry } from '../../services/pathTree.js';
import {
  copyTree,
  type LinkTarget,
  tempSiblingOf,
} from '../../services/treeCopy.js';
import { deleteTree, TreeDeleteError } from '../../services/treeDelete.js';
import { withTreeLock } from '../../util/lockManager.js';
import {
  type OperationContext,
  operationContext,
  type OperationPath,
  requireAbsent,
  requireParentFolder,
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
import { linkTargets, requireTreeInScope } from './pathTreeChecks.js';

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
  await copyTree(tree, target.fsPath, plan.links);
  try {
    await deleteTree(tree);
  } catch (error) {
    if (!(error instanceof TreeDeleteError)) throw error;
    changed(source, target);
    const left = leftUrls(source, error.left);
    logOperationEvent({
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
 * True when two stats name one file (a rename that changes letter case
 * on a case-insensitive filesystem).
 *
 * @param a - Stats of one path.
 * @param b - Stats of the other, if it exists.
 * @returns Whether they are one file.
 */
const sameFile = (
  a: { dev: number; ino: number },
  b: { dev: number; ino: number } | null,
): boolean => b !== null && a.dev === b.dev && a.ino === b.ino;

/** `pathMove` and `pathRename`. */
export const pathMoveRenameHandlers: HandlersFor<'pathMove' | 'pathRename'> = {
  pathMove: async ({ params, body }, request) => {
    const ctx = operationContext(request);
    const source = routeTarget(ctx, params['*'], true);
    const target = targetIn(
      ctx,
      body.destination,
      body.name ?? path.basename(source.fsPath),
    );
    refuseIntoItself(source.fsPath, target.fsPath);
    return withTreeLock([source.fsPath, target.fsPath], async () => {
      const tree = await sourceTree(source);
      await requireParentFolder(target);
      await requireAbsent(target);
      requireTreeInScope(ctx, tree, source, target);
      const links = await linkTargets(ctx, tree, source, target);
      const folder = await fsp.stat(path.dirname(target.fsPath));
      const crossDrive = folder.dev !== tree.stats.dev;
      if (crossDrive) requireCopySize(tree);
      const preview = previewOrConfirm(
        body,
        'move',
        previewOf(tree, [source.url, target.url], crossDrive),
      );
      if (preview) return ok(preview);
      await moveTree({ ctx, tree, source, target, links, crossDrive });
      changed(source, target);
      logOperationEvent({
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
    const source = routeTarget(ctx, params['*'], true);
    const folderUrl = source.url.slice(0, source.url.lastIndexOf('/'));
    const target = targetIn(ctx, folderUrl, body.name);
    return withTreeLock([source.fsPath, target.fsPath], async () => {
      const tree = await sourceTree(source);
      const existing = await fsp.lstat(target.fsPath).catch(() => null);
      // Only the letter case changes: the same file under another spelling.
      const caseOnly =
        target.fsPath !== source.fsPath && sameFile(tree.stats, existing);
      if (!caseOnly) await requireAbsent(target);
      requireTreeInScope(ctx, tree, source, target);
      const preview = previewOrConfirm(
        body,
        'rename',
        previewOf(tree, [source.url, target.url]),
      );
      if (preview) return ok(preview);
      if (caseOnly) {
        const temp = tempSiblingOf(target.fsPath);
        await fsp.rename(source.fsPath, temp);
        await fsp.rename(temp, target.fsPath);
      } else await fsp.rename(source.fsPath, target.fsPath);
      changed(source, target);
      logOperationEvent({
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
