/**
 * Link availability: the `linkInfo` handler (`GET /api/link-info/*`), what views and exports are available for a path.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { getConfig } from '../../config/index.js';
import {
  ARCHIVE_FORMATS,
  type DiagramEngine,
  diagramFormats,
  DOCUMENT_FORMATS,
} from '../../services/exportFormats.js';
import { loadMarkdownDocument } from '../../services/markdownDocument.js';
import { PLANTUML_EXTS } from '../../util/fileDetection.js';
import { getRoots } from '../../util/platform.js';
import { fsPathOf, requirePath } from './routePath.js';
import { requireInScope } from './scopeGuard.js';

/** A diagram source's engine and export route, by extension. */
function diagramRoute(
  ext: string,
): { engine: DiagramEngine; route: string } | null {
  if (ext === '.mmd') return { engine: 'mermaid', route: 'mermaid-export' };
  if (PLANTUML_EXTS.includes(ext))
    return { engine: 'plantuml', route: 'plantuml-export' };
  return null;
}

/** Export links of `formats` on `route` for `reqPath`. */
const exportLinksOf = (
  route: string,
  reqPath: string,
  formats: readonly string[],
) =>
  formats.map((format) => ({
    format,
    url: `/api/${route}/${reqPath}?format=${format}`,
  }));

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
    const ext = path.extname(resolved).toLowerCase();

    const pageUrl = `/browse/${reqPath}`;
    let rawUrl: string | null = null;
    const exportLinks: { format: string; url: string }[] = [];

    if (isDirectory) {
      // Archives are insider-only, in every format export accepts (#294).
      if (request.accessMode === 'insider')
        exportLinks.push(...exportLinksOf('export', reqPath, ARCHIVE_FORMATS));
    } else {
      rawUrl = `/api/raw/${reqPath}`;

      const diagram = diagramRoute(ext);
      if (diagram) {
        // Only what the engine can produce on this host (#283).
        exportLinks.push(
          ...exportLinksOf(
            diagram.route,
            reqPath,
            diagramFormats(diagram.engine),
          ),
        );
      } else if (await loadMarkdownDocument(resolved)) {
        // Whatever export accepts: native or watcher-rendered Markdown.
        exportLinks.push(...exportLinksOf('export', reqPath, DOCUMENT_FORMATS));
      }
    }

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
