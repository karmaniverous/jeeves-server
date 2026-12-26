/**
 * `downloadLink`'s answer when it names a format: a signed link to that export of the path (Decision 232), logged as `download_link_issued` with its format. The access hook has checked the path against the caller's scopes. Reads the file system; appends to the event log.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import type { ServerResponse } from '@karmaniverous/jeeves-server-core';
import type { FastifyRequest } from 'fastify';

import { ExportUnsupported, NotFound, Unauthorized } from '../../api/errors.js';
import { computeExportLinkKey } from '../../auth/exportLinks.js';
import { linkSignerOf } from '../../auth/issuerLinks.js';
import { getConfig } from '../../config/index.js';
import { logOperationEvent } from '../../services/operationEvents.js';
import { pathExports } from '../../services/pathExports.js';
import { encodeUrlPath, getRoots } from '../../util/platform.js';
import { pathKeyQuery } from '../../util/shareQuery.js';
import { expiryAfter, requireLinkOrigin } from './linkIssue.js';
import { actorOf } from './pathOperationContext.js';
import { fsPathOf, NOT_FOUND_MESSAGE, requirePath } from './routePath.js';

/**
 * A link to one export of a path, signed by the caller.
 *
 * @param request - The request, its access checked.
 * @param spelled - The route's `*`.
 * @param format - The format asked for.
 * @returns The link and its expiry.
 * @throws `SERVER_NOT_FOUND` (404), `SERVER_EXPORT_UNSUPPORTED` (400) naming
 *   the formats the path has, `SERVER_WATCHER_UNAVAILABLE` (502) when only
 *   the watcher could say, or `SERVER_NOT_CONFIGURED` (501) without an
 *   origin for the link.
 */
export async function issueExportLink(
  request: FastifyRequest,
  spelled: string | undefined,
  format: string,
): Promise<ServerResponse<'downloadLink'>> {
  const reqPath = requirePath(spelled);
  const config = getConfig();
  const resolved = fsPathOf(reqPath, getRoots(config.roots));
  if (!fs.existsSync(resolved)) throw new NotFound(NOT_FOUND_MESSAGE);
  const exports = await pathExports(resolved, {
    // Without the watcher, a text file may still be a document; it is never
    // a folder or a diagram.
    requireWatcher: format === 'pdf' || format === 'docx',
  });
  if (!exports?.formats.includes(format))
    throw new ExportUnsupported(
      exports
        ? `This path exports as ${exports.formats.join(', ')}, not ${format}`
        : 'This file has no exports: leave format out to download it as it is',
    );

  const origin = requireLinkOrigin(request, 'a download link');
  const identity = request.access?.identity;
  const signer = identity && linkSignerOf(config, identity);
  // The access hook admits no identity without one.
  if (!signer) throw new Unauthorized('An identity is required');
  const path = `/${reqPath}`;
  const exp = expiryAfter(config.files.downloadLinkTtlMinutes);
  const key = computeExportLinkKey(signer, { path, format, exp });
  logOperationEvent({
    kind: 'download_link_issued',
    actor: actorOf(request),
    path,
    format,
    exp,
  });
  return {
    url: `${origin}/api/${exports.route}${encodeUrlPath(path)}?format=${format}&${pathKeyQuery(key, exp)}`,
    exp,
  };
}
