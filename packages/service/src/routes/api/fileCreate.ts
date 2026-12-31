/**
 * Create routes (Decisions 39, 43, 46): `fileCreate` (POST /api/create-file/*: a new file, empty, with text `content` or with `contentBase64` up to `files.createBase64MaxBytes`), `fileUpload` (PUT /api/upload/*: a new file of the raw body, which `api/uploadRequest.ts` limits to `files.uploadMaxMb`; with `replace=1`, the existing file replaced over a precondition, in `fileReplace.ts`) and `directoryCreate` (POST /api/create-directory/*: a new folder). None overwrites (409); each needs the parent folder, check the name, the scopes and the refused paths, run under the path's lock, drop the folder's listing cache and log `path_created`. Writes the file system.
 *
 * @packageDocumentation
 */

import fsp from 'node:fs/promises';
import path from 'node:path';

import { capArg, Conflict, TooLarge } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { getConfig } from '../../config/index.js';
import { logDoneEvent } from '../../services/doneEvents.js';
import { requireEntryName } from '../../services/entryName.js';
import { invalidateListing } from '../../services/listingDetails.js';
import { requireUnreservedName } from '../../services/tempReach.js';
import { sha256Of } from '../../util/fileSha256.js';
import { withFileLock, withTreeLock } from '../../util/lockManager.js';
import { replaceUpload } from './fileReplace.js';
import {
  browseUrl,
  type OperationContext,
  operationContext,
  type OperationPath,
  refuseResolved,
  requireParentFolder,
  routeTarget,
} from './pathOperationContext.js';
import { replacePrecondition } from './replacePrecondition.js';
import { requireInsider } from './scopeGuard.js';

/**
 * The bytes of a new file.
 *
 * @param body - `fileCreate`'s body.
 * @returns The bytes.
 * @throws `SERVER_TOO_LARGE` (413) when `contentBase64` decodes to more than
 *   `files.createBase64MaxBytes`.
 */
function newFileBytes(body: {
  content?: string;
  contentBase64?: string;
}): Buffer {
  if (body.contentBase64 === undefined)
    return Buffer.from(body.content ?? '', 'utf8');
  const bytes = Buffer.from(body.contentBase64, 'base64');
  const cap = getConfig().files.createBase64MaxBytes;
  if (bytes.length > cap)
    throw new TooLarge(
      `contentBase64 decodes to ${String(bytes.length)} bytes, over the ${String(cap)}-byte limit (files.createBase64MaxBytes); upload larger files with fileUpload`,
    );
  return bytes;
}

/**
 * The checked path a create route makes: its name is no temporary
 * sibling's (Decision 118), refused before the path is looked at.
 *
 * @param ctx - The context.
 * @param reqPath - The `*` parameter.
 * @returns The path.
 * @throws `SERVER_INVALID_REQUEST` (400) for a reserved name.
 */
export function newEntry(
  ctx: OperationContext,
  reqPath: string,
): OperationPath {
  requireUnreservedName(browseUrl(reqPath).split('/').pop() ?? '');
  const target = routeTarget(ctx, reqPath, false, 'write');
  requireEntryName(path.basename(target.fsPath));
  return target;
}

/**
 * Rethrow a create's file system error; a path taken meanwhile is a
 * conflict.
 *
 * @param error - The file system error.
 * @param target - The path.
 * @throws `SERVER_CONFLICT` (409) for `EEXIST`, else the error itself.
 */
function rethrow(error: unknown, target: OperationPath): never {
  if ((error as NodeJS.ErrnoException).code === 'EEXIST')
    throw new Conflict(capArg(`${target.url} already exists`));
  throw error;
}

/**
 * Finish a create: drop the folder's listing cache and log it.
 *
 * @param ctx - The context.
 * @param target - The new entry.
 */
function created(ctx: OperationContext, target: OperationPath): void {
  invalidateListing(target.fsPath);
  logDoneEvent({
    kind: 'path_created',
    actor: ctx.actor,
    paths: [target.url],
    entries: 1,
  });
}

/**
 * Write a new file under its lock, never over an existing path, then drop
 * the folder's listing cache and log it.
 *
 * @param ctx - The context.
 * @param target - The checked new path.
 * @param bytes - Its bytes.
 */
async function writeNewFile(
  ctx: OperationContext,
  target: OperationPath,
  bytes: Buffer,
): Promise<void> {
  await withFileLock(target.fsPath, async () => {
    refuseResolved(ctx, target, false);
    await requireParentFolder(target);
    // `wx`: never overwrite, even a file made since the checks.
    await fsp
      .writeFile(target.fsPath, bytes, { flag: 'wx' })
      .catch((e: unknown) => rethrow(e, target));
  });
  created(ctx, target);
}

/** `fileCreate`, `fileUpload` and `directoryCreate`. */
export const fileCreateHandlers: HandlersFor<
  'fileCreate' | 'fileUpload' | 'directoryCreate'
> = {
  fileCreate: async ({ params, body }, request) => {
    const ctx = operationContext(request);
    const target = newEntry(ctx, params['*']);
    const bytes = newFileBytes(body);
    await writeNewFile(ctx, target, bytes);
    return ok({
      created: target.url,
      size: bytes.length,
      sha256: sha256Of(bytes),
    });
  },
  fileUpload: async ({ params, query, body }, request) => {
    const sha = replacePrecondition(query, request.headers['if-match']);
    if (sha !== undefined) {
      requireInsider(request);
      return ok(await replaceUpload(request, params['*'], body, sha));
    }
    const ctx = operationContext(request);
    const target = newEntry(ctx, params['*']);
    await writeNewFile(ctx, target, body);
    return ok({ created: target.url, size: body.length });
  },
  directoryCreate: async ({ params }, request) => {
    const ctx = operationContext(request);
    const target = newEntry(ctx, params['*']);
    await withTreeLock([target.fsPath], async () => {
      refuseResolved(ctx, target, false);
      await requireParentFolder(target);
      await fsp.mkdir(target.fsPath).catch((e: unknown) => rethrow(e, target));
    });
    created(ctx, target);
    return ok({ created: target.url });
  },
};
