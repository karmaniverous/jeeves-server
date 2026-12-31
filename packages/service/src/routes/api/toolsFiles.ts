/**
 * jeeves-tools and `jeeves-admin` for the callers whose scopes allow `/jeeves-tools` (spec 3.22 Designs 4 to 6): `toolsDownload` streams either file, never cached; `issueToolsLink` is `downloadLink`'s answer for them, a signed link for a caller with no credential of its own (npm), logged as `download_link_issued`; `toolsDashboard` is what the Connect page's reply adds. The access hook has checked the scope of the first two. Reads the build cache; appends to the event log.
 *
 * @packageDocumentation
 */

import type { ServerResponse } from '@karmaniverous/jeeves-server-core';
import type { FastifyRequest } from 'fastify';

import { NotFound, Unauthorized } from '../../api/errors.js';
import type { HandlersFor } from '../../api/handlerTypes.js';
import { TOOLS_PATH } from '../../auth/accessLevel.js';
import { isAdminIdentity } from '../../auth/admin.js';
import type { Identity } from '../../auth/credentials.js';
import { linkSignerOf } from '../../auth/issuerLinks.js';
import { canAccessTools, toolsUrlPath } from '../../auth/toolsAccess.js';
import { computeToolsLinkKey } from '../../auth/toolsLinks.js';
import { getConfig } from '../../config/index.js';
import {
  adminPlugin,
  type OfferedFile,
} from '../../services/claude/adminPlugin.js';
import { logOperationEvent } from '../../services/operationEvents.js';
import { expiryAfter, requireLinkOrigin } from './linkIssue.js';
import { actorOf } from './pathOperationContext.js';
import { streamFile } from './streamFile.js';

/** Why there is nothing to download. */
const NOT_OFFERED = 'This instance offers no such file.';

/**
 * An offered file.
 *
 * @param name - The name asked for, with or without a version.
 * @returns It.
 * @throws `SERVER_NOT_FOUND` (404) when it isn't offered (any more).
 */
function requireOffered(name: string): OfferedFile {
  const file = adminPlugin()?.file(name);
  if (!file) throw new NotFound(NOT_OFFERED);
  return file;
}

/** The download's handler. */
export const toolsFilesHandlers: HandlersFor<'toolsDownload'> = {
  toolsDownload: ({ params }) => {
    const { name, path } = requireOffered(params.file);
    return streamFile(path, name, NOT_OFFERED, {
      'content-type': name.endsWith('.zip')
        ? 'application/zip'
        : 'application/gzip',
      'cache-control': 'private, no-store',
    });
  },
};

/**
 * A link to one of the files, signed by the caller. It names the version
 * served now, whichever name was asked for, so it opens exactly the file it
 * was made for.
 *
 * @param request - The request, its access checked.
 * @param asked - The file's name.
 * @returns The link and its expiry.
 * @throws `SERVER_NOT_FOUND` (404) when the file isn't offered, or
 *   `SERVER_NOT_CONFIGURED` (501) without an origin for the link.
 */
export function issueToolsLink(
  request: FastifyRequest,
  asked: string,
): ServerResponse<'downloadLink'> {
  const { name } = requireOffered(asked);
  const config = getConfig();
  const origin = requireLinkOrigin(request, 'a download link');
  const identity = request.access?.identity;
  const signer = identity && linkSignerOf(config, identity);
  // The access hook admits no identity without one.
  if (!signer) throw new Unauthorized('An identity is required');
  const exp = expiryAfter(config.files.downloadLinkTtlMinutes);
  const key = computeToolsLinkKey(signer, name, exp);
  logOperationEvent({
    kind: 'download_link_issued',
    actor: actorOf(request),
    path: `${TOOLS_PATH}/${name}`,
    exp,
  });
  return { url: `${origin}${toolsUrlPath(name)}?k=${key}&exp=${exp}`, exp };
}

/**
 * What the Connect page's reply says about the two files.
 *
 * @param identity - The calling browser session.
 * @returns It, or undefined for a caller without access, so that the page
 *   can't hint at it, and when there is nothing to say. Only an admin is told
 *   of an error.
 */
export function toolsDashboard(
  identity: Identity,
): ServerResponse<'claudeDashboard'>['admin'] {
  if (!canAccessTools(identity)) return undefined;
  const plugin = adminPlugin();
  const served = plugin?.served() ?? null;
  const error = isAdminIdentity(identity) ? plugin?.lastError() : undefined;
  return served || error ? { served, ...(error ? { error } : {}) } : undefined;
}
