/**
 * `diagram` (`GET /api/diagram/:type/:hash`): an embedded diagram rendered to SVG from its registered source (kept across restarts, #294) at the narrower of the PlantUML render policy it was registered under and the caller's (restricted for an MCP key), sanitized and sandboxed (Decisions 51, 54). The type is validated by the catalog; the hash (with an optional `.svg`) here, and it must be the source's key under that type. A PlantUML render depends on who asks, so only the browser that asked caches it, per `Authorization`.
 *
 * @packageDocumentation
 */

import { ExportFailed, InvalidRequest, NotFound } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { diagramKey } from '../../services/diagramCache.js';
import { recallDiagramSource } from '../../services/diagramRegistry.js';
import { renderDiagramToSvg } from '../../services/embeddedDiagrams.js';
import { sanitizeSvg } from '../../services/sanitize.js';
import { sandboxHeaders } from '../../util/activeContent.js';
import { DIAGRAM_CONTENT_TYPES } from '../../util/fileDetection.js';
import { renderPolicyOf } from './requestRenderPolicy.js';

const SVG_TYPE = DIAGRAM_CONTENT_TYPES.svg;

/** The diagram handler. */
export const diagramsHandlers: HandlersFor<'diagram'> = {
  diagram: async ({ params }, request) => {
    const hash = params.hash.replace(/\.svg$/, '');
    if (!/^[a-f0-9]{64}$/.test(hash)) throw new InvalidRequest('Invalid hash');

    // The hash is the key of the source under its engine: asked for under
    // another engine, it is not found, so it is never rendered or cached
    // under a key it doesn't own.
    const entry = recallDiagramSource(hash);
    if (
      !entry ||
      diagramKey(
        params.type,
        entry.source,
        entry.contextDir,
        entry.policy ?? 'unrestricted',
      ) !== hash
    )
      throw new NotFound('Diagram source not found (may have expired)');

    const svg = await renderDiagramToSvg(
      params.type,
      entry,
      renderPolicyOf(request),
    );
    if (!svg) throw new ExportFailed('Renderer returned empty result');

    // The web client inserts it into the page: sanitized (Decision 54),
    // and sandboxed when opened on its own (Decision 51).
    return ok(sanitizeSvg(svg), {
      'content-type': SVG_TYPE,
      // A PlantUML render depends on who asks (an MCP key's bearer header):
      // kept by the asking browser only, and per credential.
      ...(params.type === 'plantuml'
        ? {
            'cache-control': 'private, max-age=86400, immutable',
            vary: 'Authorization',
          }
        : { 'cache-control': 'public, max-age=86400, immutable' }),
      ...sandboxHeaders(SVG_TYPE),
    });
  },
};
