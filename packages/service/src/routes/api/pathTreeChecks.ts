/**
 * Checks on every entry of a tree an operation changes, run under its lock before anything changes: each entry (and, for a copy or move, its new path) must be in the caller's scopes, and each link must lead somewhere inside the roots and the caller's scopes, else the operation is refused naming it (403 `SERVER_OUT_OF_SCOPE`, next-file-operations.md, Links inside trees). Links are recreated pointing at the same target, or at its copy when the target lies inside the copied folder. Reads the file system.
 *
 * @packageDocumentation
 */

import fsp from 'node:fs/promises';
import path from 'node:path';

import { capArg, OutOfScope } from '../../api/errors.js';
import { levelRefusal } from '../../auth/accessLevel.js';
import { realPathOfNearest } from '../../auth/browsePaths.js';
import { underARoot } from '../../services/pathGuards.js';
import type { Tree, TreeEntry } from '../../services/pathTree.js';
import type { LinkTarget } from '../../services/treeCopy.js';
import { keyWithin, pathKey } from '../../util/pathKey.js';
import { fsPathToUrl } from '../../util/platform.js';
import type {
  OperationContext,
  OperationPath,
} from './pathOperationContext.js';
import { identityAccess, requireIdentity } from './scopeGuard.js';

/**
 * The browse path of a tree entry under a top browse path.
 *
 * @param top - The top's browse path.
 * @param entry - The entry.
 * @returns Its browse path.
 */
export const entryUrl = (top: string, entry: TreeEntry): string =>
  entry.relative ? `${top}/${entry.relative.split(path.sep).join('/')}` : top;

/**
 * True when the caller may read what a link leads to: enough, because it is
 * recreated and not followed.
 *
 * @param ctx - The context.
 * @param url - The browse path of its target.
 * @returns Whether they may.
 */
const mayRead = (ctx: OperationContext, url: string): boolean =>
  identityAccess(ctx.request, url)('read');

/**
 * Refuse a tree with an entry outside the caller's scopes, at its path or
 * (copy, move) at its new one, each at the level the operation needs there.
 *
 * @param ctx - The context.
 * @param tree - The source tree.
 * @param source - The source.
 * @param target - The new path, for a copy or move.
 * @throws `SERVER_OUT_OF_SCOPE` (403) naming the entry.
 */
export function requireTreeInScope(
  ctx: OperationContext,
  tree: Tree,
  source: OperationPath,
  target?: OperationPath,
): void {
  if (requireIdentity(ctx.request).scopes === null) return;
  const tops = target ? [source, target] : [source];
  for (const entry of tree.entries)
    for (const { url: top, level } of tops) {
      const url = entryUrl(top, entry);
      const allows = identityAccess(ctx.request, url);
      if (!allows(level)) throw levelRefusal(allows, level, capArg(`(${url})`));
    }
}

/**
 * Where a link leads, if anywhere allowed.
 *
 * @param ctx - The context.
 * @param entry - The link.
 * @returns Its real target, or null when it is broken or leads outside the
 *   roots or the caller's scopes.
 */
async function allowedTarget(
  ctx: OperationContext,
  entry: TreeEntry,
): Promise<string | null> {
  const real = await fsp.realpath(entry.fsPath).catch(() => null);
  if (real === null || !underARoot(real, ctx.roots)) return null;
  return mayRead(ctx, fsPathToUrl(real, ctx.roots)) ? real : null;
}

/**
 * Check every link of a tree to be copied or moved, and say how to recreate
 * each one.
 *
 * @param ctx - The context.
 * @param tree - The source tree.
 * @param source - The source.
 * @param target - The new path.
 * @returns How to recreate each link, by its source path.
 * @throws `SERVER_OUT_OF_SCOPE` (403) naming the first link that is broken
 *   or leads outside the roots or the caller's scopes.
 */
export async function linkTargets(
  ctx: OperationContext,
  tree: Tree,
  source: OperationPath,
  target: OperationPath,
): Promise<(entry: TreeEntry) => LinkTarget> {
  // Inside a copied folder, a link to a sibling follows the copy.
  const topReal = tree.stats.isDirectory()
    ? await fsp.realpath(source.fsPath)
    : null;
  const targets = new Map<string, LinkTarget>();
  for (const entry of tree.entries.filter((e) => e.kind === 'link')) {
    const real = await allowedTarget(ctx, entry);
    if (real === null)
      throw new OutOfScope(capArg(`(link ${entryUrl(source.url, entry)})`));
    const inside =
      topReal !== null && keyWithin(pathKey(real), pathKey(topReal));
    const to = inside
      ? path.join(target.fsPath, path.relative(topReal, real))
      : real;
    const isFolder = (await fsp.stat(real)).isDirectory();
    targets.set(entry.fsPath, {
      target: to,
      type: isFolder && process.platform === 'win32' ? 'junction' : 'file',
    });
  }
  return (entry) => {
    const found = targets.get(entry.fsPath);
    if (!found) throw new Error('Link not checked');
    return found;
  };
}

/**
 * Check the relative links of a tree that moves or is renamed in one step:
 * they keep their text, so each must still lead inside the moved tree, or
 * inside the roots and the caller's scopes, from its new place.
 *
 * @param ctx - The context.
 * @param tree - The source tree.
 * @param source - The source.
 * @param target - The new path.
 * @throws `SERVER_OUT_OF_SCOPE` (403) naming the first link that would
 *   lead elsewhere.
 */
export async function requireLinksFrom(
  ctx: OperationContext,
  tree: Tree,
  source: OperationPath,
  target: OperationPath,
): Promise<void> {
  for (const entry of tree.entries.filter((e) => e.kind === 'link')) {
    const text = await fsp.readlink(entry.fsPath);
    if (path.isAbsolute(text)) continue;
    const moved = path.join(target.fsPath, entry.relative);
    const leads = path.resolve(path.dirname(moved), text);
    if (keyWithin(pathKey(leads), pathKey(target.fsPath))) continue;
    const real = realPathOfNearest(leads);
    if (
      !underARoot(real, ctx.roots) ||
      !mayRead(ctx, fsPathToUrl(real, ctx.roots))
    )
      throw new OutOfScope(capArg(`(link ${entryUrl(source.url, entry)})`));
  }
}
