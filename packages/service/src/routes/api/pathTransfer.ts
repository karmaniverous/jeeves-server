/**
 * What a copy and a move share (next-file-operations.md): the target in the destination folder, never below the source (a target equal to it exists, so 409); then, under the one tree lock on both paths, both paths as they resolve on disk, the source tree, the destination folder, nothing at the target, every entry in scope at both paths and every link checked. Reads the file system.
 *
 * @packageDocumentation
 */

import path from 'node:path';

import {
  refuseIntoItself,
  refuseResolvedIntoItself,
} from '../../services/pathGuards.js';
import {
  type Tree,
  type TreeEntry,
  withoutTempSiblings,
} from '../../services/pathTree.js';
import type { LinkTarget } from '../../services/treeCopy.js';
import {
  type OperationContext,
  type OperationPath,
  refuseResolved,
  requireAbsent,
  requireParentFolder,
  sourceTree,
  targetIn,
} from './pathOperationContext.js';
import { linkTargets, requireTreeInScope } from './pathTreeChecks.js';

/**
 * The target of a copy or move: both only add to the destination, so it needs
 * `write`.
 *
 * @param ctx - The context.
 * @param source - The source.
 * @param body - The destination folder and the optional new name.
 * @returns The target.
 */
export function transferTarget(
  ctx: OperationContext,
  source: OperationPath,
  body: { destination: string; name?: string },
): OperationPath {
  const name = body.name ?? path.basename(source.fsPath);
  const target = targetIn(ctx, body.destination, name, 'write');
  refuseIntoItself(source.fsPath, target.fsPath);
  return target;
}

/**
 * Check a copy or move under its lock, before anything changes.
 *
 * @param ctx - The context.
 * @param source - The source.
 * @param target - The target.
 * @param copy - True for a copy, which leaves the source's temporary
 *   siblings out (Decision 118); a move takes them along.
 * @returns The source tree and how to recreate its links.
 */
export async function checkTransfer(
  ctx: OperationContext,
  source: OperationPath,
  target: OperationPath,
  copy = false,
): Promise<{ tree: Tree; links: (entry: TreeEntry) => LinkTarget }> {
  refuseResolved(ctx, source, true);
  refuseResolved(ctx, target, true);
  refuseResolvedIntoItself(source.fsPath, target.fsPath);
  const scanned = await sourceTree(source);
  const tree = copy ? withoutTempSiblings(scanned) : scanned;
  await requireParentFolder(target);
  await requireAbsent(target);
  requireTreeInScope(ctx, tree, source, target);
  const links = await linkTargets(ctx, tree, source, target);
  return { tree, links };
}
