/**
 * The reading entries for MCP clients beside `fileContent`: `fileImage` (an image's bytes with its real type, up to `mcp.maxImageBytes`; Decision 42), `downloadLink` (an expiring link to exactly one file on the raw route, signed with a key derived from the caller's seed, logged; Decisions 43, 47, 50; or, with a `format`, to an export of the path, `exportLinkIssue.ts`; or to jeeves-tools and `jeeves-admin`, `toolsFiles.ts`) and `guide` (the jeeves-server guide for MCP clients, its recipe evaluated per call; Decision 72). Reads the file system; `downloadLink` appends to the event log.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import {
  NotAFile,
  NotFound,
  TooLarge,
  Unauthorized,
  UnsupportedMedia,
} from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { toolsFileOf } from '../../auth/toolsAccess.js';
import { getConfig } from '../../config/index.js';
import { serverGuide } from '../../services/mcpContent.js';
import { logOperationEvent } from '../../services/operationEvents.js';
import { createFileLink } from '../../services/shareLinks.js';
import { NOSNIFF } from '../../util/activeContent.js';
import { readHead } from '../../util/fileHead.js';
import { IMAGE_SIGNATURE_BYTES, imageTypeOf } from '../../util/imageType.js';
import { getRoots } from '../../util/platform.js';
import { issueExportLink } from './exportLinkIssue.js';
import { expiryAfter, requireLinkOrigin } from './linkIssue.js';
import { actorOf } from './pathOperationContext.js';
import { fsPathOf, NOT_FOUND_MESSAGE, requirePath } from './routePath.js';
import { issueToolsLink } from './toolsFiles.js';

/**
 * The file a reading entry addresses: its browse path (leading `/`) and
 * where it is on disk.
 *
 * @param spelled - The route's `*`.
 * @param folderMessage - The message for a folder.
 * @returns The browse path, the file's path and its size.
 * @throws `SERVER_NOT_FOUND` (404) or `SERVER_NOT_A_FILE` (400).
 */
function requireFile(spelled: string | undefined, folderMessage: string) {
  const reqPath = requirePath(spelled);
  const resolved = fsPathOf(reqPath, getRoots(getConfig().roots));
  if (!fs.existsSync(resolved)) throw new NotFound(NOT_FOUND_MESSAGE);
  const stats = fs.statSync(resolved);
  if (stats.isDirectory()) throw new NotAFile(folderMessage);
  return { urlPath: '/' + reqPath, resolved, size: stats.size };
}

/** The reading entries' handlers. */
export const readingEntryHandlers: HandlersFor<
  'fileImage' | 'downloadLink' | 'guide'
> = {
  fileImage: ({ params }) => {
    const { resolved, size } = requireFile(
      params['*'],
      'fileImage returns one image file, not a folder',
    );
    const name = path.basename(resolved);
    const type = imageTypeOf(readHead(resolved, IMAGE_SIGNATURE_BYTES));
    if (!type)
      throw new UnsupportedMedia(
        `${name} is not a PNG, JPEG, GIF or WebP image: use downloadLink to get it`,
      );
    const max = getConfig().mcp.maxImageBytes;
    if (size > max)
      throw new TooLarge(
        `${name} is ${String(size)} bytes, over the ${String(max)}-byte image limit (mcp.maxImageBytes): use downloadLink to get it`,
      );
    return Promise.resolve(
      ok(fs.readFileSync(resolved), { 'content-type': type, ...NOSNIFF }),
    );
  },
  downloadLink: async ({ params, query }, request) => {
    const toolsFile = toolsFileOf(`/${params['*']}`, () =>
      getRoots(getConfig().roots),
    );
    if (toolsFile !== undefined) return ok(issueToolsLink(request, toolsFile));
    if (query.format !== undefined)
      return ok(await issueExportLink(request, params['*'], query.format));
    const { urlPath } = requireFile(
      params['*'],
      'downloadLink links one file: for a folder, ask for format zip or tar',
    );
    const config = getConfig();
    const origin = requireLinkOrigin(request, 'a download link');
    // An MCP key or a grant signs with the insider's login seed, a machine
    // key with its own (Decision 50): the access hook resolved it. A
    // grant's link is bound to the grant, so it ends with it (spec 3.19
    // §5.4).
    const seed = request.authSeed;
    // The access hook admits no identity without one (as for `share`).
    if (!seed) throw new Unauthorized('An identity is required');

    const exp = expiryAfter(config.files.downloadLinkTtlMinutes);
    const share = createFileLink(
      seed,
      urlPath,
      exp,
      request.access?.identity?.grantId,
    );
    const url = `${origin}${share.url.replace(/^\/browse/, '/api/raw')}&download=1`;
    logOperationEvent({
      kind: 'download_link_issued',
      actor: actorOf(request),
      path: urlPath,
      exp,
    });
    return ok({ url, exp });
  },
  guide: async (_input, request) =>
    ok(await serverGuide(request.log, getConfig()), {
      'content-type': 'text/markdown; charset=utf-8',
    }),
};
