/**
 * `diagram` (`GET /api/diagram/:type/:hash`): an embedded diagram rendered to SVG from its registered source (kept across restarts, #294). The type is validated by the catalog; the hash (with an optional `.svg`) here, and it must be the source's key under that type.
 *
 * @packageDocumentation
 */

import { ExportFailed, InvalidRequest, NotFound } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { diagramKey } from '../../services/diagramCache.js';
import { recallDiagramSource } from '../../services/diagramRegistry.js';
import { renderDiagramToSvg } from '../../services/embeddedDiagrams.js';

/** The diagram handler. */
export const diagramsHandlers: HandlersFor<'diagram'> = {
  diagram: async ({ params }) => {
    const hash = params.hash.replace(/\.svg$/, '');
    if (!/^[a-f0-9]{64}$/.test(hash)) throw new InvalidRequest('Invalid hash');

    // The hash is the key of the source under its engine: asked for under
    // another engine, it is not found, so it is never rendered or cached
    // under a key it doesn't own.
    const entry = recallDiagramSource(hash);
    if (
      !entry ||
      diagramKey(params.type, entry.source, entry.contextDir) !== hash
    )
      throw new NotFound('Diagram source not found (may have expired)');

    const svg = await renderDiagramToSvg(params.type, entry);
    if (!svg) throw new ExportFailed('Renderer returned empty result');

    return ok(svg, {
      'content-type': 'image/svg+xml',
      'cache-control': 'public, max-age=86400, immutable',
    });
  },
};
