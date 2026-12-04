/**
 * What every file and folder operation resolves before it changes anything (next-file-operations.md): the caller (insider, actor name, scopes), the source path (scope-checked by the access hook, refused paths checked here), the target path in a destination folder (traversal, name, scopes and refused paths checked by the handler; refused paths as spelt before the lock and as they resolve under it) and the existence checks each operation runs under its lock. Reads the file system.
 *
 * @packageDocumentation
 */

import fsp from 'node:fs/promises';
import path from 'node:path';

import type { FastifyRequest } from 'fastify';

import {
  capArg,
  Conflict,
  InvalidPath,
  NotADirectory,
  NotFound,
} from '../../api/errors.js';
import { getConfig } from '../../config/index.js';
import { requireEntryName } from '../../services/entryName.js';
import {
  type PathGuards,
  pathGuardsOf,
  refusePath,
  refuseResolvedPath,
} from '../../services/pathGuards.js';
import { scanTree, type Tree } from '../../services/pathTree.js';
import { getRoots, type RootEntry } from '../../util/platform.js';
import { requireNoTraversal } from './contentRoute.js';
import { fsPathOf, NOT_FOUND_MESSAGE } from './routePath.js';
import { requireInScope, requireInsider } from './scopeGuard.js';

/** A path an operation addresses: on disk and as a browse path. */
export interface OperationPath {
  /** Absolute file system path. */
  fsPath: string;
  /** Browse path as the caller spelled it (leading `/`). */
  url: string;
}

/** The caller and configuration of one operation. */
export interface OperationContext {
  /** The request (its scopes and identity). */
  request: FastifyRequest;
  /** The roots. */
  roots: RootEntry[];
  /** The refused-path guards. */
  guards: PathGuards;
  /** Who acts: the identity's name (an insider's email or a key name). */
  actor: string;
}

/**
 * The context of an operation: insiders only (never a share credential).
 *
 * @param request - The request.
 * @returns The context.
 * @throws `SERVER_INSIDER_REQUIRED` (403) for a share credential.
 */
export function operationContext(request: FastifyRequest): OperationContext {
  requireInsider(request);
  const config = getConfig();
  const roots = getRoots(config.roots);
  return {
    request,
    roots,
    guards: pathGuardsOf(config, roots),
    actor: actorOf(request),
  };
}

/**
 * Who acts, as the event log names them: the identity's name (an insider's
 * email or a key name).
 *
 * @param request - The request.
 * @returns The name.
 */
export const actorOf = (request: FastifyRequest): string =>
  request.access?.identity?.name ?? request.insiderEmail ?? 'unknown';

/**
 * A browse path with one leading slash and no trailing one.
 *
 * @param spelled - The path as given.
 * @returns It, normalised.
 */
export const browseUrl = (spelled: string): string =>
  '/' + spelled.replace(/^\/+/, '').replace(/\/+$/, '');

/**
 * Refuse a browse path that isn't spelt plainly: more than one leading
 * `/`, an empty or `.` segment,
 * or (Windows) a backslash, any of which would name another folder than the
 * spelling shows (`..` is refused already).
 *
 * @param spelled - The path as given.
 * @param platform - The platform (default: this process's).
 * @throws `SERVER_INVALID_PATH` (400).
 */
export function requirePlainPath(
  spelled: string,
  platform: NodeJS.Platform = process.platform,
): void {
  // One leading `/` is the browse path without it (#351 finding 22); a
  // second one leaves an empty segment, refused below.
  const inner = spelled.replace(/^\//, '').replace(/\/+$/, '');
  const odd =
    (platform === 'win32' && inner.includes('\\')) ||
    inner.split('/').some((segment) => segment === '' || segment === '.');
  if (odd) throw new InvalidPath('Invalid path');
}

/**
 * The path a route's `*` addresses, checked against the refused paths.
 *
 * @param ctx - The context.
 * @param reqPath - The `*` parameter.
 * @param tree - True when everything beneath it changes too.
 * @returns The path.
 */
export function routeTarget(
  ctx: OperationContext,
  reqPath: string,
  tree: boolean,
): OperationPath {
  requirePlainPath(reqPath);
  const url = browseUrl(reqPath);
  // Defence in depth: the access hook also checks the route path.
  requireInScope(ctx.request, url);
  const fsPath = fsPathOf(url, ctx.roots);
  refusePath(fsPath, ctx.guards, tree);
  return { fsPath, url };
}

/**
 * A new entry's path in a folder the request body names: no `..`, an
 * allowed name, in the caller's scopes and not a refused path.
 *
 * @param ctx - The context.
 * @param folderUrl - The folder's browse path.
 * @param name - The entry's name.
 * @returns The path.
 */
export function targetIn(
  ctx: OperationContext,
  folderUrl: string,
  name: string,
): OperationPath {
  requireNoTraversal(folderUrl);
  requirePlainPath(folderUrl);
  requireEntryName(name);
  const url = `${browseUrl(folderUrl)}/${name}`.replace(/^\/\//, '/');
  // Before anything is read, so a 404 or 409 never tells a caller what
  // exists outside its scopes.
  requireInScope(ctx.request, url);
  const fsPath = fsPathOf(url, ctx.roots);
  // The new entry brings a tree along (copy, move, rename).
  refusePath(fsPath, ctx.guards, true);
  return { fsPath, url };
}

/**
 * Refuse a path as it resolves on disk (under the operation's lock, so a
 * link or junction put in place while it waited is caught).
 *
 * @param ctx - The context.
 * @param target - A path already checked as spelt.
 * @param tree - True when everything beneath it changes too.
 * @throws `SERVER_FORBIDDEN` or `SERVER_OUT_OF_SCOPE` (403).
 */
export function refuseResolved(
  ctx: OperationContext,
  target: OperationPath,
  tree: boolean,
): void {
  refuseResolvedPath(target.fsPath, ctx.guards, tree);
}

/**
 * Scan the source of an operation (under its lock).
 *
 * @param source - The source.
 * @returns Its tree.
 * @throws `SERVER_NOT_FOUND` (404) when it isn't there.
 */
export async function sourceTree(source: OperationPath): Promise<Tree> {
  try {
    return await scanTree(source.fsPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      throw new NotFound(NOT_FOUND_MESSAGE);
    throw error;
  }
}

/**
 * Require nothing at a target path (under its lock).
 *
 * @param target - The target.
 * @throws `SERVER_CONFLICT` (409) when something is there.
 */
export async function requireAbsent(target: OperationPath): Promise<void> {
  const there = await fsp.lstat(target.fsPath).then(
    () => true,
    () => false,
  );
  if (there) throw new Conflict(capArg(`${target.url} already exists`));
}

/**
 * Require the folder a new entry goes into (under the entry's lock).
 *
 * @param target - The new entry.
 * @throws `SERVER_NOT_FOUND` (404) without the folder,
 *   `SERVER_NOT_A_DIRECTORY` (400) when it is a file.
 */
export async function requireParentFolder(
  target: OperationPath,
): Promise<void> {
  const stats = await fsp.stat(path.dirname(target.fsPath)).catch(() => null);
  if (!stats) throw new NotFound('Folder not found');
  if (!stats.isDirectory()) throw new NotADirectory('Not a folder');
}
