/**
 * Diagram export routes — standalone Mermaid and PlantUML file rendering.
 *
 * Extracted from export.ts to maintain single responsibility and stay within
 * the 300 LOC limit. Both handlers share a common cache-then-render pattern
 * via `serveDiagramExport()`. PlantUML renders under the requester's
 * render policy, and its cache key follows that policy.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import {
  capArg,
  ExportFailed,
  ExportUnsupported,
  NotFound,
} from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { getConfig } from '../../config/index.js';
import {
  cacheDiagramBuffer,
  diagramKey,
  getCachedDiagramBuffer,
  policyKey,
} from '../../services/diagramCache.js';
import {
  type DiagramEngine,
  diagramFormats,
} from '../../services/exportFormats.js';
import {
  type MermaidFormat,
  renderMermaidToBuffer,
} from '../../services/mermaid.js';
import { renderPlantUmlToBuffer } from '../../services/plantuml.js';
import { requireChrome } from '../../services/puppeteer.js';
import type { RenderPolicy } from '../../services/renderPolicy.js';
import { sandboxHeaders } from '../../util/activeContent.js';
import { attachmentDisposition } from '../../util/contentDisposition.js';
import {
  DIAGRAM_CONTENT_TYPES,
  PLANTUML_EXTS,
} from '../../util/fileDetection.js';
import { getRoots } from '../../util/platform.js';
import { renderPolicyOf } from './requestRenderPolicy.js';
import { fsPathOf, requirePath } from './routePath.js';

/**
 * Each engine's name in messages, and the message of a failed render,
 * kept as 3.16 sent it (the wire baseline records `Plantuml render failed`).
 */
const ENGINES: Record<DiagramEngine, { label: string; renderFailed: string }> =
  {
    mermaid: { label: 'Mermaid', renderFailed: 'Mermaid render failed' },
    plantuml: { label: 'PlantUML', renderFailed: 'Plantuml render failed' },
  };

/**
 * The format to render: `svg` when none is asked for, else the asked
 * format if the engine can produce it on this host. Anything else is
 * `SERVER_EXPORT_UNSUPPORTED` naming the supported formats, never a
 * different format under the asked-for name (#283).
 */
function exportFormat(engine: DiagramEngine, asked: string | undefined) {
  if (!asked) return 'svg';
  const supported = diagramFormats(engine);
  if (supported.includes(asked)) return asked;
  throw new ExportUnsupported(
    `${ENGINES[engine].label} diagrams export as ${supported.join(', ')}, not ${capArg(asked)}`,
  );
}

/**
 * A diagram buffer with its content-type and download disposition; SVG
 * sandboxed (Decision 51).
 */
function diagramResult(
  buffer: Buffer | Uint8Array,
  format: string,
  downloadName: string,
) {
  const contentType =
    DIAGRAM_CONTENT_TYPES[format] ?? 'application/octet-stream';
  return ok(buffer, {
    'content-type': contentType,
    'content-disposition': attachmentDisposition(downloadName),
    ...sandboxHeaders(contentType),
  });
}

/**
 * Serve a diagram export with cache-first semantics.
 *
 * Checks the diagram cache, renders on miss, caches the result, and
 * returns the response. This eliminates the duplicated cache-then-render pattern
 * between the Mermaid and PlantUML handlers.
 */
async function serveDiagramExport(
  engine: DiagramEngine,
  resolved: string,
  ext: string,
  format: string,
  policy: RenderPolicy,
  render: (resolved: string, format: string) => Promise<Buffer | null>,
): Promise<ReturnType<typeof diagramResult>> {
  const source = fs.readFileSync(resolved, 'utf8');
  const baseName = path.basename(resolved, ext);
  const downloadName = `${baseName}.${format}`;
  const key = policyKey(
    diagramKey(engine, source, path.dirname(resolved)),
    engine,
    policy,
  );

  const cached = getCachedDiagramBuffer(key, format);
  if (cached) return diagramResult(cached, format, downloadName);

  // Mermaid renders in Chrome; its renderer reports any failure as null.
  if (engine === 'mermaid') requireChrome();
  const buffer = await render(resolved, format);
  if (!buffer) throw new ExportFailed(ENGINES[engine].renderFailed);

  cacheDiagramBuffer(key, buffer, format);
  return diagramResult(buffer, format, downloadName);
}

/** The `exportMermaid` and `exportPlantUml` handlers. */
export const diagramExportHandlers: HandlersFor<
  'exportMermaid' | 'exportPlantUml'
> = {
  exportMermaid: ({ params, query }) => {
    const resolved = fsPathOf(
      requirePath(params['*']),
      getRoots(getConfig().roots),
    );
    if (!fs.existsSync(resolved) || !resolved.toLowerCase().endsWith('.mmd'))
      throw new NotFound('Mermaid file not found');

    const format = exportFormat('mermaid', query.format);

    return serveDiagramExport(
      'mermaid',
      resolved,
      '.mmd',
      format,
      // Mermaid reads no files: its key and render ignore the policy.
      'unrestricted',
      (filePath, fmt) => renderMermaidToBuffer(filePath, fmt as MermaidFormat),
    );
  },
  exportPlantUml: ({ params, query }, request) => {
    const resolved = fsPathOf(
      requirePath(params['*']),
      getRoots(getConfig().roots),
    );
    const ext = path.extname(resolved).toLowerCase();
    if (!fs.existsSync(resolved) || !PLANTUML_EXTS.includes(ext))
      throw new NotFound('PlantUML file not found');

    const format = exportFormat('plantuml', query.format);
    const policy = renderPolicyOf(request);

    return serveDiagramExport(
      'plantuml',
      resolved,
      ext,
      format,
      policy,
      (filePath, fmt) => renderPlantUmlToBuffer(filePath, fmt, policy),
    );
  },
};
