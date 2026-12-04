/**
 * `renderDiagram` (`POST /api/render-diagram`, Decisions 41, 52, 60, 61, 71): a Mermaid or PlantUML diagram from a browse path (scope-checked) or from source text, as PNG or SVG. PlantUML runs on the local jar alone, always restricted (URL and standard-library includes, no local file); Mermaid with `securityLevel: 'strict'`. `diagrams.render.maxSourceBytes` and `diagrams.render.timeoutMs` apply; output over `mcp.maxImageBytes` is 413; PlantUML without the jar or Java is 501; a source the jar refuses (an include it may not read, a syntax error) is 400 `SERVER_INVALID_REQUEST` with PlantUML's message, never its error image. SVG is sandboxed when opened (Decision 51). Renders take a slot of the server's one render pool (rows T27b, T27c), waiting within the time limit. Reads files, spawns Java or Chrome.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import {
  capArg,
  ExportFailed,
  InvalidPath,
  InvalidRequest,
  NotAFile,
  NotConfigured,
  NotFound,
  TooLarge,
} from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { getConfig } from '../../config/index.js';
import { renderMermaidSourceToBuffer } from '../../services/mermaid.js';
import {
  PlantUmlRefused,
  renderPlantUmlLocally,
} from '../../services/plantuml.js';
import { JarRunError } from '../../services/plantumlJar.js';
import { requireChrome } from '../../services/puppeteer.js';
import { NARROWEST_RENDER_POLICY } from '../../services/renderPolicy.js';
import { sandboxHeaders } from '../../util/activeContent.js';
import { DIAGRAM_CONTENT_TYPES } from '../../util/fileDetection.js';
import { getRoots } from '../../util/platform.js';
import { collapseEmptySegments, requireNoTraversal } from './contentRoute.js';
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
 * @param spelled - The file's browse path, as given.
 * @param maxBytes - The source size limit, checked before the file is read.
 * @returns Its text.
 * @throws `SERVER_INVALID_PATH`, `SERVER_OUT_OF_SCOPE`, `SERVER_NOT_FOUND`,
 *   `SERVER_NOT_A_FILE` or `SERVER_TOO_LARGE`.
 */
function scopedSource(
  request: Parameters<HandlersFor<'renderDiagram'>['renderDiagram']>[1],
  spelled: string,
  maxBytes: number,
): string {
  requireNoTraversal(spelled);
  // One leading `/` at most, as on every path input (#351 finding 22).
  if (spelled.startsWith('//')) throw new InvalidPath('Invalid path');
  // An empty segment is read as none, as on the route paths (finding 34).
  const browsePath = collapseEmptySegments(spelled);
  requireInScope(request, browsePath);
  const fsPath = fsPathOf(browsePath, getRoots(getConfig().roots));
  if (!fs.existsSync(fsPath)) throw new NotFound(NOT_FOUND_MESSAGE);
  const stats = fs.statSync(fsPath);
  if (!stats.isFile())
    throw new NotAFile('renderDiagram renders a file, not a directory');
  if (stats.size > maxBytes)
    throw new TooLarge(sourceTooLarge(stats.size, maxBytes));
  return fs.readFileSync(fsPath, 'utf8');
}

/** Message of 413 for a source over the limit. */
const sourceTooLarge = (bytes: number, max: number) =>
  `Diagram source is ${String(bytes)} bytes; renderDiagram renders at most ${String(max)}`;

/**
 * Run `render` and settle with it, or reject with `SERVER_EXPORT_FAILED`
 * once `ms` have passed since the call, waiting for a render slot included:
 * the signal `render` gets aborts then, so a render still waiting never
 * starts; one that started keeps its slot until it ends (mermaid-cli takes
 * no time limit and finishes in the background).
 */
async function renderWithin<T>(
  render: (signal: AbortSignal) => Promise<T>,
  ms: number,
): Promise<T> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new ExportFailed(timedOut(ms));
      controller.abort(error);
      reject(error);
    }, ms);
  });
  try {
    return await Promise.race([render(controller.signal), limit]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The configured PlantUML jar.
 *
 * @returns Its path.
 * @throws `SERVER_NOT_CONFIGURED` when none is configured or it is missing.
 */
function requireJar(): string {
  const { jarPath } = getConfig().plantuml;
  if (!jarPath || !fs.existsSync(jarPath))
    throw new NotConfigured(NO_JAVA_MESSAGE);
  return jarPath;
}

/** Render PlantUML on the local jar, restricted, mapping jar failures to route errors. */
async function renderPlantUml(
  jarPath: string,
  source: string,
  format: 'svg' | 'png',
  { timeoutMs, signal }: { timeoutMs: number; signal: AbortSignal },
): Promise<Buffer | null> {
  try {
    return await renderPlantUmlLocally(jarPath, source, format, {
      policy: NARROWEST_RENDER_POLICY,
      timeoutMs,
      signal,
    });
  } catch (err) {
    // An error image is no render: a client must see that it failed.
    if (err instanceof PlantUmlRefused)
      throw new InvalidRequest(
        capArg(`PlantUML refused the diagram: ${err.message}`),
      );
    if (err instanceof JarRunError && err.javaMissing)
      throw new NotConfigured(NO_JAVA_MESSAGE);
    if (err instanceof JarRunError && err.tooLarge)
      throw new TooLarge('The rendered diagram is over the output limit');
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
        : scopedSource(request, body.path, maxSourceBytes);
    const sourceBytes = Buffer.byteLength(source, 'utf8');
    if (sourceBytes > maxSourceBytes)
      throw new TooLarge(sourceTooLarge(sourceBytes, maxSourceBytes));

    const format = body.format ?? 'png';
    // What the host lacks is refused at once, before waiting for a slot.
    let render: (signal: AbortSignal) => Promise<Buffer | null>;
    if (body.type === 'plantuml') {
      const jarPath = requireJar();
      render = (signal) =>
        renderPlantUml(jarPath, source, format, { timeoutMs, signal });
    } else {
      requireChrome();
      render = (signal) => renderMermaidSourceToBuffer(source, format, signal);
    }
    // Every caller's render waits for a slot of the one pool (T27b, T27c).
    const buffer = await renderWithin(render, timeoutMs);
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
