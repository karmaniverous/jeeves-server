/**
 * `uploadLink` (POST /api/upload-link/*; #359; Decisions 97, 105, 113, 115): an expiring signed URL on the upload route that writes one browse path, as spelt, with no key (`curl -T <file> <url>`). Insiders only, within their scopes. `create` needs a path that doesn't exist (409 now) in a folder that does; `replace` an existing file (404), and names the version it replaces: the hash the caller gives (409 when already stale) or, left out, the one the file holds now. Signed as `auth/uploadLinks.ts` says, expiring after `files.uploadLinkTtlMinutes`, logged as `upload_link_issued`. Reads the file system; appends to the event log.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import type { UploadLinkBody } from '@karmaniverous/jeeves-server-core';
import type { FastifyRequest } from 'fastify';

import {
  Conflict,
  InvalidRequest,
  NotAFile,
  NotConfigured,
  NotFound,
  Unauthorized,
} from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import {
  computeUploadLinkKey,
  uploadLinkQuery,
  uploadLinkSeedOf,
  type UploadLinkTerms,
} from '../../auth/uploadLinks.js';
import { getConfig } from '../../config/index.js';
import { logOperationEvent } from '../../services/operationEvents.js';
import { sha256Of } from '../../util/fileSha256.js';
import { encodeUrlPath, getRoots } from '../../util/platform.js';
import { getLinkOrigin } from '../../util/publicOrigin.js';
import { newEntry } from './fileCreate.js';
import {
  actorOf,
  browseUrl,
  operationContext,
  refuseResolved,
  requireAbsent,
  requireParentFolder,
} from './pathOperationContext.js';
import { fsPathOf, requirePath } from './routePath.js';

/** One minute, in milliseconds. */
const MINUTE_MS = 60_000;

/**
 * Check that a create link can be used: a new name, in an existing
 * folder, at a path that holds nothing yet.
 *
 * @param request - The request.
 * @param reqPath - The route's `*`.
 * @throws What `fileUpload` would answer now: `SERVER_INVALID_REQUEST`
 *   (400) for a reserved name, `SERVER_NOT_FOUND` (404) without the folder,
 *   `SERVER_CONFLICT` (409) when the path exists.
 */
async function requireCreatable(
  request: FastifyRequest,
  reqPath: string,
): Promise<void> {
  const ctx = operationContext(request);
  const target = newEntry(ctx, reqPath);
  refuseResolved(ctx, target, false);
  await requireParentFolder(target);
  await requireAbsent(target);
}

/**
 * The version a replace link replaces: the given hash, which must still be
 * the file's, or the file's current one.
 *
 * @param reqPath - The route's `*`.
 * @param given - The caller's hash, if any.
 * @returns The lowercase hash.
 * @throws `SERVER_NOT_FOUND` (404), `SERVER_NOT_A_FILE` (400) or
 *   `SERVER_CONFLICT` (409).
 */
async function replacedVersion(
  reqPath: string,
  given: string | undefined,
): Promise<string> {
  const real = fsPathOf(reqPath, getRoots(getConfig().roots));
  const stat = await fs.promises.stat(real).catch(() => null);
  if (!stat)
    throw new NotFound('File not found: a replace link replaces a file');
  if (!stat.isFile()) throw new NotAFile('Can only replace files');
  const current = sha256Of(await fs.promises.readFile(real));
  if (given !== undefined && given.toLowerCase() !== current)
    throw new Conflict(
      'The file changed since that sha256: read it again, or leave expectedSha256 out to replace the version it holds now',
    );
  return current;
}

/**
 * The terms of the link a body asks for, checked against the file system.
 *
 * @param request - The request.
 * @param reqPath - The route's `*`.
 * @param body - The body.
 * @param exp - The expiry.
 * @returns The terms.
 */
async function termsOf(
  request: FastifyRequest,
  reqPath: string,
  body: UploadLinkBody,
  exp: string,
): Promise<UploadLinkTerms> {
  const path = browseUrl(reqPath);
  if (body.mode === 'create') {
    if (body.expectedSha256 !== undefined)
      throw new InvalidRequest(
        'expectedSha256 names a version to replace: send it with mode replace',
      );
    await requireCreatable(request, reqPath);
    return { path, exp, mode: 'create' };
  }
  const sha256 = await replacedVersion(reqPath, body.expectedSha256);
  return { path, exp, mode: 'replace', sha256 };
}

/** `uploadLink`. */
export const uploadLinkHandlers: HandlersFor<'uploadLink'> = {
  uploadLink: async ({ params, body }, request) => {
    const reqPath = requirePath(params['*']);
    const config = getConfig();
    const origin = getLinkOrigin(config, request);
    if (!origin)
      throw new NotConfigured(
        'No public origin is known (set publicUrl), so an upload link would not work outside the server',
      );
    const identity = request.access?.identity;
    const seed = identity && uploadLinkSeedOf(config, identity);
    // The access hook admits no identity without one.
    if (!seed) throw new Unauthorized('An identity is required');

    const exp = String(
      Date.now() + config.files.uploadLinkTtlMinutes * MINUTE_MS,
    );
    const terms = await termsOf(request, reqPath, body, exp);
    const key = computeUploadLinkKey(seed, terms);
    const url = `${origin}/api/upload${encodeUrlPath(terms.path)}?${uploadLinkQuery(key, terms)}`;
    logOperationEvent({
      kind: 'upload_link_issued',
      actor: actorOf(request),
      path: terms.path,
      exp,
      mode: terms.mode,
    });
    return ok({
      url,
      exp,
      mode: terms.mode,
      ...(terms.sha256 === undefined ? {} : { expectedSha256: terms.sha256 }),
    });
  },
};
