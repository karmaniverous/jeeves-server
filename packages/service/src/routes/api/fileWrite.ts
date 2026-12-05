/**
 * Whole-file write API route for insiders.
 *
 * Handler: `fileWrite` (PUT /api/file/*; replaces an existing file's content through the write path, `util/replaceFile.ts`, under the lock of its real path; scope-checked; logs `file_written`)
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import type { FastifyRequest } from 'fastify';

import {
  Conflict,
  InvalidRequest,
  NotAFile,
  NotFound,
} from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { getConfig } from '../../config/index.js';
import { invalidateListing } from '../../services/listingDetails.js';
import { logOperationEvent } from '../../services/operationEvents.js';
import { sha256Of } from '../../util/fileSha256.js';
import { getRoots } from '../../util/platform.js';
import { withRealFileLock } from '../../util/realFileLock.js';
import { replaceFile } from '../../util/replaceFile.js';
import { actorOf, browseUrl } from './pathOperationContext.js';
import { fsPathOf } from './routePath.js';
import { requireInScope, requireInsider } from './scopeGuard.js';

/** What a whole-file write wrote. */
interface Written {
  /** The file's browse path. */
  path: string;
  /** Bytes written. */
  size: number;
  /** The hex SHA-256 of the bytes written. */
  sha256: string;
}

/**
 * Log a whole-file write (Decisions 98, 103): who wrote which path, its
 * size and hash, never the content.
 *
 * @param kind - `file_written` (`fileWrite`) or `file_block_edited` (`fileMutate`).
 * @param request - The request.
 * @param written - What was written.
 */
export function logFileWrite(
  kind: 'file_written' | 'file_block_edited',
  request: FastifyRequest,
  written: Written,
): void {
  logOperationEvent({ kind, actor: actorOf(request), ...written });
}

/**
 * `fileWrite`: overwrite an existing file with `content` (insiders, in
 * scope), only over the version the caller read when it sends
 * `expectedSha256`, which an MCP key must (Decision 78). The body is
 * validated by the catalog.
 */
export const fileWriteHandlers: HandlersFor<'fileWrite'> = {
  fileWrite: async ({ params, body }, request) => {
    requireInsider(request);

    const reqPath = params['*'];
    // Defence in depth: the access hook also enforces scopes.
    requireInScope(request, reqPath);

    const resolved = fsPathOf(reqPath, getRoots(getConfig().roots));

    const { content, expectedSha256 } = body;
    if (
      expectedSha256 === undefined &&
      request.access?.identity?.kind === 'mcpKey'
    )
      throw new InvalidRequest(
        'expectedSha256 is required with an MCP key: send the sha256 fileContent returned when you read the file',
      );
    const bytes = Buffer.from(content, 'utf8');
    // Checked and written under the per-file lock block mutations take
    // (Decision 15), on the file's real path (Decision 112), so a full-file
    // write (undo/redo) can't interleave with a block edit, and a file
    // removed while the write waited is not made again; the hash is
    // compared under the same lock (T13a). A write failure is a logged,
    // masked 500 (the cause names the path) and leaves the old content.
    await withRealFileLock(resolved, async (real) => {
      const stat = await fs.promises.stat(real).catch(() => null);
      if (!stat) throw new NotFound('File not found');
      if (!stat.isFile()) throw new NotAFile('Can only write to files');
      if (
        expectedSha256 !== undefined &&
        sha256Of(await fs.promises.readFile(real)) !==
          expectedSha256.toLowerCase()
      )
        throw new Conflict(
          'The file changed since it was read, so nothing was written: read it again, reapply your change and write with the new sha256',
        );
      await replaceFile(real, bytes);
      invalidateListing(real);
    });
    invalidateListing(resolved);
    const written = {
      // The browse path, as every other reply (T30, #351 finding 30): 3.16
      // answered the file system path, showing the host's layout.
      path: browseUrl(reqPath),
      size: bytes.length,
      sha256: sha256Of(bytes),
    };
    logFileWrite('file_written', request, written);
    return ok({ ok: true as const, ...written });
  },
};
