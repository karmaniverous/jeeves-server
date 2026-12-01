/**
 * Create routes (Decisions 39, 43, 46): `fileCreate` (POST /api/create-file/*: a new file, empty, with text `content` or with `contentBase64` up to `files.createBase64MaxBytes`), `fileUpload` (PUT /api/upload/*: a new file of the raw body, up to `files.uploadMaxMb`) and `directoryCreate` (POST /api/create-directory/*: a new folder). None overwrites (409); each needs the parent folder, check the name, the scopes and the refused paths, run under the path's lock, drop the folder's listing cache and log `path_created`. Writes the file system.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';

import { capArg, Conflict, TooLarge } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { requireUploadSize } from '../../api/uploadRequest.js';
import { getConfig } from '../../config/index.js';
import { requireEntryName } from '../../services/entryName.js';
import { invalidateListing } from '../../services/listingDetails.js';
import { logOperationEvent } from '../../services/operationEvents.js';
import { withFileLock, withTreeLock } from '../../util/lockManager.js';
import {
  type OperationContext,
  operationContext,
  type OperationPath,
  requireParentFolder,
  routeTarget,
} from './pathOperationContext.js';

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
 * The checked path a create route makes.
 *
 * @param ctx - The context.
 * @param reqPath - The `*` parameter.
 * @returns The path.
 */
function newEntry(ctx: OperationContext, reqPath: string): OperationPath {
  const target = routeTarget(ctx, reqPath, false);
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
  logOperationEvent({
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
      sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    });
  },
  fileUpload: async ({ params, body }, request) => {
    const ctx = operationContext(request);
    const target = newEntry(ctx, params['*']);
    // A chunked body declares no length for the hook to check.
    requireUploadSize(body.length);
    await writeNewFile(ctx, target, body);
    return ok({ created: target.url, size: body.length });
  },
  directoryCreate: async ({ params }, request) => {
    const ctx = operationContext(request);
    const target = newEntry(ctx, params['*']);
    await withTreeLock([target.fsPath], async () => {
      await requireParentFolder(target);
      await fsp.mkdir(target.fsPath).catch((e: unknown) => rethrow(e, target));
    });
    created(ctx, target);
    return ok({ created: target.url });
  },
};
