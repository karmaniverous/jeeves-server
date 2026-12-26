/**
 * Link availability: the `linkInfo` handler (`GET /api/link-info/*`), what views and exports are available for a path.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { getConfig } from '../../config/index.js';
import { pathExports } from '../../services/pathExports.js';
import { getRoots } from '../../util/platform.js';
import { fsPathOf, requirePath } from './routePath.js';
import { requireInScope } from './scopeGuard.js';

/** `linkInfo`: what views and exports exist for a path. */
export const linkInfoHandlers: HandlersFor<'linkInfo'> = {
  linkInfo: async ({ params }, request) => {
    const reqPath = requirePath(params['*']);
    const resolved = fsPathOf(reqPath, getRoots(getConfig().roots));

    let stats: ReturnType<typeof fs.statSync>;
    try {
      stats = fs.statSync(resolved);
    } catch {
      return ok({ exists: false as const });
    }
    const isDirectory = stats.isDirectory();
    // Navigation access covers directories; files must be in scope.
    if (!isDirectory) requireInScope(request, reqPath);

    const pageUrl = `/browse/${reqPath}`;
    const rawUrl = isDirectory ? null : `/api/raw/${reqPath}`;
    // Archives are for insiders only (#294).
    const exports =
      isDirectory && request.accessMode !== 'insider'
        ? null
        : await pathExports(resolved);
    const exportLinks = (exports?.formats ?? []).map((format) => ({
      format,
      url: `/api/${exports!.route}/${reqPath}?format=${format}`,
    }));

    return ok({
      exists: true as const,
      isDirectory,
      pageUrl,
      rawUrl,
      // The raw URL that always downloads (#316).
      downloadUrl: rawUrl === null ? null : `${rawUrl}?download=1`,
      exportLinks,
    });
  },
};
