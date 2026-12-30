/**
 * Unified file mutation endpoint: edit-block, delete-block, insert-block,
 * edit-cell, toggle-checkbox (`fileMutationActions.ts`). Insider-only, .md
 * files only, under the lock of the file's real path; each logs
 * `file_block_edited` (Decision 103) and answers the file's version before
 * and after it.
 *
 * @packageDocumentation
 */

import { InvalidRequest } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { getConfig } from '../../config/index.js';
import { invalidateListing } from '../../services/listingDetails.js';
import { requireReachable } from '../../services/tempReach.js';
import { getRoots } from '../../util/platform.js';
import { withRealFileLock } from '../../util/realFileLock.js';
import { applyMutation, type MutationBody } from './fileMutationActions.js';
import { logFileWrite } from './fileWriteEvent.js';
import { browseUrl } from './pathOperationContext.js';
import { fsPathOf, requirePath } from './routePath.js';
import { requireInScope, requireInsider } from './scopeGuard.js';

/**
 * `fileMutate`: apply one block mutation to a Markdown file. The body
 * (action and its fields) is validated by the catalog.
 */
export const fileMutationHandlers: HandlersFor<'fileMutate'> = {
  fileMutate: async ({ params, body }, request) => {
    requireInsider(request);
    const reqPath = requirePath(params['*']);

    // Defence in depth: the access hook also enforces scopes.
    requireInScope(request, reqPath);

    const roots = getRoots(getConfig().roots);
    // Before the name is judged: a temporary sibling answers as any other
    // route answers it, as if absent (Decision 118).
    requireReachable(reqPath, roots);
    if (!reqPath.endsWith('.md'))
      throw new InvalidRequest('Only .md files are supported');

    const resolved = fsPathOf(reqPath, roots);
    // The catalog's refinement checked the action's own fields.
    const mutation = body as MutationBody;
    const { previousSha256, ...written } = await withRealFileLock(
      resolved,
      (real) => applyMutation(real, mutation),
    );
    invalidateListing(resolved);
    logFileWrite('file_block_edited', request, {
      path: browseUrl(reqPath),
      ...written,
    });
    return ok({ ok: true as const, previousSha256, sha256: written.sha256 });
  },
};
