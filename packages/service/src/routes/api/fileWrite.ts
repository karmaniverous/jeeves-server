/**
 * Whole-file write API route for insiders.
 *
 * Handler: `fileWrite` (PUT /api/file/*; overwrites an existing file; scope-checked)
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import {
  Conflict,
  InvalidRequest,
  NotAFile,
  NotFound,
} from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { getConfig } from '../../config/index.js';
import { invalidateListing } from '../../services/listingDetails.js';
import { sha256Of } from '../../util/fileSha256.js';
import { withFileLock } from '../../util/lockManager.js';
import { getRoots } from '../../util/platform.js';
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
    if (
      expectedSha256 === undefined &&
      request.access?.identity?.kind === 'mcpKey'
    )
      throw new InvalidRequest(
        'expectedSha256 is required with an MCP key: send the sha256 fileContent returned when you read the file',
      );
    const bytes = Buffer.from(content, 'utf8');
    // Checked and written under the per-file lock block mutations take
    // (Decision 15), so a full-file write (undo/redo) can't interleave
    // with a block edit, and a file removed while the write waited is not
    // made again; the hash is compared under the same lock (T13a). A write
    // failure is a logged, masked 500 (the cause names the path).
    await withFileLock(resolved, async () => {
      const stat = await fs.promises.stat(resolved).catch(() => null);
      if (!stat) throw new NotFound('File not found');
      if (!stat.isFile()) throw new NotAFile('Can only write to files');
      if (
        expectedSha256 !== undefined &&
        sha256Of(await fs.promises.readFile(resolved)) !==
          expectedSha256.toLowerCase()
      )
        throw new Conflict(
          'The file changed since it was read, so nothing was written: read it again, reapply your change and write with the new sha256',
        );
      await fs.promises.writeFile(resolved, bytes);
    });
    invalidateListing(resolved);
    return ok({
      ok: true as const,
      // The browse path, as every other reply (T30, #351 finding 30): 3.16
      // answered the file system path, showing the host's layout.
      path: browseUrl(reqPath),
      size: bytes.length,
      sha256: sha256Of(bytes),
    });
  },
};
