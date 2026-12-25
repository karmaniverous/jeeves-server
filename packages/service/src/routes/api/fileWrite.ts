/**
 * Whole-file write API route for insiders.
 *
 * Handler: `fileWrite` (PUT /api/file/*; replaces an existing file's content through `fileWriting.ts`, under the lock of its real path; the server's config file is loaded at once; scope-checked; logs `file_written`)
 *
 * @packageDocumentation
 */

import { InvalidRequest } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { isMcpIdentity } from '../../auth/mcpIdentity.js';
import { getConfig } from '../../config/index.js';
import { sha256Of } from '../../util/fileSha256.js';
import { getRoots } from '../../util/platform.js';
import { requireExistingFile, requireVersion } from './fileVersion.js';
import { logFileWrite } from './fileWriteEvent.js';
import { isConfigFile, writeExistingFile } from './fileWriting.js';
import { browseUrl } from './pathOperationContext.js';
import { fsPathOf } from './routePath.js';
import { requireInScope, requireInsider } from './scopeGuard.js';

/**
 * `fileWrite`: overwrite an existing file with `content` (insiders, in
 * scope), only over the version the caller read when it sends
 * `expectedSha256`, which an MCP key must (Decision 78), and everyone
 * must for the server's config file. The body is validated by the catalog.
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
    const { configReport } = await writeExistingFile(
      resolved,
      request.log,
      async (real, replace) => {
        await requireExistingFile(real, {
          notFound: 'File not found',
          notAFile: 'Can only write to files',
        });
        // Written blind, an older copy would bring back keys rotated since.
        if (expectedSha256 === undefined && isConfigFile(real))
          throw new InvalidRequest(
            "expectedSha256 is required to write the server's config file: send the sha256 fileContent returned when you read the file",
          );
        if (expectedSha256 !== undefined)
          await requireVersion(
            real,
            expectedSha256,
            'The file changed since it was read, so nothing was written: read it again, reapply your change and write with the new sha256',
          );
        await replace(bytes);
      },
    );
    const written = {
      // The browse path, as every other reply (T30, #351 finding 30): 3.16
      // answered the file system path, showing the host's layout.
      path: browseUrl(reqPath),
      size: bytes.length,
      sha256: sha256Of(bytes),
    };
    logFileWrite('file_written', request, written);
    return ok({ ok: true as const, ...written, ...configReport });
  },
};
