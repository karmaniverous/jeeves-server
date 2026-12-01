/**
 * `renderDiagram` (`POST /api/render-diagram`, Decisions 41, 52, 60, 61, 71): a Mermaid or PlantUML diagram from a browse path (scope-checked) or from source text, as PNG or SVG. PlantUML runs on the local jar alone, always restricted (URL and standard-library includes, no local file); Mermaid with `securityLevel: 'strict'`. `diagrams.render.maxSourceBytes` and `diagrams.render.timeoutMs` apply; output over `mcp.maxImageBytes` is 413; PlantUML without the jar or Java is 501. SVG is sandboxed when opened (Decision 51). Reads files, spawns Java or Chrome.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import {
  ExportFailed,
  NotAFile,
  NotConfigured,
  NotFound,
  TooLarge,
} from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { getConfig } from '../../config/index.js';
import { renderMermaidSourceToBuffer } from '../../services/mermaid.js';
import { renderPlantUmlLocally } from '../../services/plantuml.js';
import { JarRunError } from '../../services/plantumlJar.js';
import { requireChrome } from '../../services/puppeteer.js';
import { NARROWEST_RENDER_POLICY } from '../../services/renderPolicy.js';
import { sandboxHeaders } from '../../util/activeContent.js';
import { DIAGRAM_CONTENT_TYPES } from '../../util/fileDetection.js';
import { getRoots } from '../../util/platform.js';
import { requireNoTraversal } from './contentRoute.js';
import { fsPathOf, NOT_FOUND_MESSAGE } from './routePath.js';
import { requireInScope } from './scopeGuard.js';

/** Message of 501 for PlantUML on a host that can't run the jar. */
export const NO_JAVA_MESSAGE =
  'renderDiagram renders PlantUML only with Java and the local PlantUML jar, which this server lacks';

/** Message of a render the time limit stopped. */
const timedOut = (ms: number) =>
  `Diagram render took longer than ${String(ms)} ms`;

/**
 * The source of a diagram file the caller may read.
 *
 * @param request - The request (its scopes).
 * @param browsePath - The file's browse path.
 * @returns Its text.
 * @throws `SERVER_INVALID_PATH`, `SERVER_OUT_OF_SCOPE`, `SERVER_NOT_FOUND` or
 *   `SERVER_NOT_A_FILE`.
 */
function scopedSource(
  request: Parameters<HandlersFor<'renderDiagram'>['renderDiagram']>[1],
  browsePath: string,
): string {
  requireNoTraversal(browsePath);
  requireInScope(request, browsePath);
  const fsPath = fsPathOf(browsePath, getRoots(getConfig().roots));
  if (!fs.existsSync(fsPath)) throw new NotFound(NOT_FOUND_MESSAGE);
  if (!fs.statSync(fsPath).isFile())
    throw new NotAFile('renderDiagram renders a file, not a directory');
  return fs.readFileSync(fsPath, 'utf8');
}

/**
 * Settle with `promise`, or reject with `SERVER_EXPORT_FAILED` after `ms`.
 * (mermaid-cli takes no time limit; its render ends on its own.)
 */
async function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new ExportFailed(timedOut(ms)));
    }, ms);
  });
  try {
    return await Promise.race([promise, limit]);
  } finally {
    clearTimeout(timer);
  }
}

/** Render PlantUML on the local jar, restricted, mapping jar failures to route errors. */
async function renderPlantUml(
  source: string,
  format: 'svg' | 'png',
  timeoutMs: number,
): Promise<Buffer | null> {
  const { jarPath } = getConfig().plantuml;
  if (!jarPath) throw new NotConfigured(NO_JAVA_MESSAGE);
  try {
    return await renderPlantUmlLocally(jarPath, source, format, {
      policy: NARROWEST_RENDER_POLICY,
      timeoutMs,
    });
  } catch (err) {
    if (err instanceof JarRunError && err.javaMissing)
      throw new NotConfigured(NO_JAVA_MESSAGE);
    if (err instanceof JarRunError && err.timedOut)
      throw new ExportFailed(timedOut(timeoutMs));
    throw new ExportFailed('Plantuml render failed');
  }
}

/** The `renderDiagram` handler. */
export const renderDiagramHandlers: HandlersFor<'renderDiagram'> = {
  renderDiagram: async ({ body }, request) => {
    const config = getConfig();
    const { timeoutMs, maxSourceBytes } = config.diagrams.render;
    // The body schema admits exactly one of path and source.
    const source =
      body.path === undefined
        ? String(body.source)
        : scopedSource(request, body.path);
    const sourceBytes = Buffer.byteLength(source, 'utf8');
    if (sourceBytes > maxSourceBytes)
      throw new TooLarge(
        `Diagram source is ${String(sourceBytes)} bytes; renderDiagram renders at most ${String(maxSourceBytes)}`,
      );

    const format = body.format ?? 'png';
    let buffer: Buffer | null;
    if (body.type === 'plantuml') {
      buffer = await renderPlantUml(source, format, timeoutMs);
    } else {
      requireChrome();
      buffer = await within(
        renderMermaidSourceToBuffer(source, format),
        timeoutMs,
      );
    }
    if (!buffer || buffer.length === 0)
      throw new ExportFailed(
        `${body.type === 'plantuml' ? 'Plantuml' : 'Mermaid'} render failed`,
      );

    const maxBytes = config.mcp.maxImageBytes;
    if (buffer.length > maxBytes)
      throw new TooLarge(
        `The rendered diagram is ${String(buffer.length)} bytes, over the ${String(maxBytes)}-byte image cap`,
      );

    const contentType = DIAGRAM_CONTENT_TYPES[format];
    return ok(buffer, {
      'content-type': contentType,
      ...sandboxHeaders(contentType),
    });
  },
};
