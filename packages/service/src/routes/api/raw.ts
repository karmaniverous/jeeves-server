/**
 * Raw file serving API route.
 *
 * Handles: GET /api/raw/*
 */

import fs from 'node:fs';
import path from 'node:path';

import { NotAFile, NotFound } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { getConfig } from '../../config/index.js';
import { isTrustedRawPath } from '../../services/rawTrust.js';
import { NOSNIFF, sandboxHeaders } from '../../util/activeContent.js';
import { attachmentDisposition } from '../../util/contentDisposition.js';
import { getContentType, isInlineType } from '../../util/fileDetection.js';
import { getRoots } from '../../util/platform.js';
import { fsPathOf, NOT_FOUND_MESSAGE, requirePath } from './routePath.js';

/** `download` values that ask for an attachment (#316). */
const DOWNLOAD_VALUES = new Set(['1', 'true']);

/**
 * `raw`: a file's bytes, typed by extension. Non-inline types, and any type
 * with `?download=1` (or `true`), download as an attachment (#316). Every
 * reply carries `nosniff`; HTML, SVG and XML are also sandboxed by a
 * content security policy (Decision 51), unless the file is under a path in
 * `raw.trustedPaths` (Decision 187).
 */
export const rawHandlers: HandlersFor<'raw'> = {
  raw: ({ params, query }) => {
    const config = getConfig();
    const urlPath = requirePath(params['*']);
    const roots = getRoots(config.roots);
    const resolved = fsPathOf(urlPath, roots);
    if (!fs.existsSync(resolved)) throw new NotFound(NOT_FOUND_MESSAGE);
    if (fs.statSync(resolved).isDirectory())
      throw new NotAFile(
        'Cannot serve directory as raw — use /api/export for ZIP',
      );

    const contentType = getContentType(path.extname(resolved).toLowerCase());
    const attachment =
      DOWNLOAD_VALUES.has(query.download ?? '') || !isInlineType(contentType);
    // Trust is decided on the file the bytes come from (D187).
    const real = fs.realpathSync.native(resolved);
    const trusted = isTrustedRawPath(
      { urlPath, real },
      config.raw?.trustedPaths ?? [],
      () => roots,
    );
    return Promise.resolve(
      ok(fs.readFileSync(real), {
        'content-type': contentType,
        // Every raw reply: no sniffing; active types also sandboxed (D51)
        // unless under a trusted path (D187).
        ...NOSNIFF,
        ...sandboxHeaders(contentType, trusted),
        ...(attachment
          ? {
              'content-disposition': attachmentDisposition(
                path.basename(resolved),
              ),
            }
          : {}),
      }),
    );
  },
};
