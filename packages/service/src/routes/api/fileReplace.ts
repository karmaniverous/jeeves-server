/**
 * `fileUpload`'s replace mode (#359; Decisions 96, 98, 114): `PUT /api/upload/*?replace=1` replaces an existing file with the body, only over the version the caller names, as `If-Match: <sha256>` or the `expectedSha256` query parameter. Without the precondition, 400; stale, 409; nothing is written in either case. The body, already in memory, is written through `fileWriting.ts` under the lock of the file's real path, with the hash check; it logs `file_replaced`. Its precondition is read by `replacePrecondition.ts`. Writes the file system.
 *
 * @packageDocumentation
 */

import type { ConfigNotLoaded } from '@karmaniverous/jeeves-server-core';
import type { FastifyRequest } from 'fastify';

import { getConfig } from '../../config/index.js';
import { logDoneEvent } from '../../services/doneEvents.js';
import { sha256Of } from '../../util/fileSha256.js';
import { getRoots } from '../../util/platform.js';
import {
  type FileMessages,
  requireExistingFile,
  requireVersion,
} from './fileVersion.js';
import { writeExistingFile } from './fileWriting.js';
import { actorOf, browseUrl } from './pathOperationContext.js';
import { fsPathOf } from './routePath.js';
import { requireInScope } from './scopeGuard.js';

/** What a replace says of a path that is no file to replace. */
export const REPLACED_FILE: FileMessages = {
  notFound: 'File not found: a replace replaces an existing file',
  notAFile: 'Can only replace files',
};

/** What a replace wrote. */
export interface Replaced {
  /** Browse path of the file. */
  replaced: string;
  /** Bytes written. */
  size: number;
  /** Their hex SHA-256. */
  sha256: string;
  /** Set when the file is the server's config and can't be loaded. */
  config?: ConfigNotLoaded;
}

/**
 * Replace an existing file with `bytes`, only over the version `sha`
 * names: checked and renamed into place under the lock of its real path,
 * then logged as `file_replaced`.
 *
 * @param request - The request (scope-checked by the access hook).
 * @param reqPath - The route's `*`.
 * @param bytes - The upload.
 * @param sha - The precondition.
 * @returns What was written.
 * @throws `SERVER_NOT_FOUND` (404), `SERVER_NOT_A_FILE` (400) or
 *   `SERVER_CONFLICT` (409); nothing is written.
 */
export async function replaceUpload(
  request: FastifyRequest,
  reqPath: string,
  bytes: Buffer,
  sha: string,
): Promise<Replaced> {
  // Defence in depth: the access hook also enforces scopes.
  requireInScope(request, reqPath);
  const resolved = fsPathOf(reqPath, getRoots(getConfig().roots));
  const { configReport } = await writeExistingFile(
    resolved,
    request.log,
    async (real, replace) => {
      await requireExistingFile(real, REPLACED_FILE);
      await requireVersion(
        real,
        sha,
        'The file changed since that sha256, so nothing was written: read its sha256 again (fileContent, or a new upload link) and upload with it',
      );
      await replace(bytes);
    },
  );
  const written = {
    path: browseUrl(reqPath),
    size: bytes.length,
    sha256: sha256Of(bytes),
  };
  // After the file was replaced, so a log that can't be written never
  // fails the replace (`doneEvents.ts`).
  logDoneEvent({ kind: 'file_replaced', actor: actorOf(request), ...written });
  return {
    replaced: written.path,
    size: written.size,
    sha256: written.sha256,
    ...configReport,
  };
}
