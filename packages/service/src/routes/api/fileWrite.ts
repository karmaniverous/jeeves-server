/**
 * Whole-file write API route for insiders.
 *
 * Handler: `fileWrite` (PUT /api/file/*; replaces an existing file's content through the write path, `util/replaceFile.ts`, under the lock of its real path; scope-checked; logs `file_written`)
 *
 * @packageDocumentation
 */

import { InvalidRequest } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { isMcpIdentity } from '../../auth/mcpIdentity.js';
import { getConfig } from '../../config/index.js';
import { invalidateListing } from '../../services/listingDetails.js';
import { sha256Of } from '../../util/fileSha256.js';
import { getRoots } from '../../util/platform.js';
import { withRealFileLock } from '../../util/realFileLock.js';
import { replaceFile } from '../../util/replaceFile.js';
import { requireExistingFile, requireVersion } from './fileVersion.js';
import { logFileWrite } from './fileWriteEvent.js';
import { browseUrl } from './pathOperationContext.js';
import { fsPathOf } from './routePath.js';
import { requireInScope, requireInsider } from './scopeGuard.js';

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
    if (expectedSha256 === undefined && isMcpIdentity(request.access?.identity))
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
      await requireExistingFile(real, {
        notFound: 'File not found',
        notAFile: 'Can only write to files',
      });
      if (expectedSha256 !== undefined)
        await requireVersion(
          real,
          expectedSha256,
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
