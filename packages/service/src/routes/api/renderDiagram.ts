/**
 * `renderDiagram` (`POST /api/render-diagram`, Decisions 41, 52, 60, 61, 71): a Mermaid or PlantUML diagram from a browse path (scope-checked) or from source text, as PNG or SVG. PlantUML runs on the local jar alone, always restricted (URL and standard-library includes, no local file); Mermaid with `securityLevel: 'strict'`. `diagrams.render.maxSourceBytes` and `diagrams.render.timeoutMs` apply; output over `mcp.maxImageBytes` is 413; PlantUML without the jar or Java is 501. SVG is sandboxed when opened (Decision 51). MCP-key calls share two render slots (T11a). Reads files, spawns Java or Chrome.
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
import {
  type ConcurrencyLimit,
  createConcurrencyLimit,
} from '../../util/concurrencyLimit.js';
import { DIAGRAM_CONTENT_TYPES } from '../../util/fileDetection.js';
import { getRoots } from '../../util/platform.js';
import { requireNoTraversal } from './contentRoute.js';
import { fsPathOf, NOT_FOUND_MESSAGE } from './routePath.js';
import { requireInScope } from './scopeGuard.js';

/** Message of 501 for PlantUML on a host that can't run the jar. */
export const NO_JAVA_MESSAGE =
  'renderDiagram renders PlantUML only with Java and the local PlantUML jar, which this server lacks';

/**
 * How many `renderDiagram` renders MCP calls run at once (T11a: the tool
 * caps concurrent renders): a render past its time limit answers 502 but
 * can't be cancelled (mermaid-cli finishes in the background), so the slots
 * bound what abandoned renders a model's retries can pile up. A call waits
 * for a slot within its time limit. Calls with any other credential are
 * not capped (next-mcp.md: the cap is the tool's).
 */
export const RENDER_CONCURRENCY = 2;

/** The render slots every MCP-key `renderDiagram` call shares. */
const RENDER_SLOTS = createConcurrencyLimit(RENDER_CONCURRENCY);

/** Message of a render the time limit stopped. */
const timedOut = (ms: number) =>
  `Diagram render took longer than ${String(ms)} ms`;

/**
 * The source of a diagram file the caller may read.
 *
 * @param request - The request (its scopes).
 * @param browsePath - The file's browse path.
 * @param maxBytes - The source size limit, checked before the file is read.
 * @returns Its text.
 * @throws `SERVER_INVALID_PATH`, `SERVER_OUT_OF_SCOPE`, `SERVER_NOT_FOUND`,
 *   `SERVER_NOT_A_FILE` or `SERVER_TOO_LARGE`.
 */
function scopedSource(
  request: Parameters<HandlersFor<'renderDiagram'>['renderDiagram']>[1],
  browsePath: string,
  maxBytes: number,
): string {
  requireNoTraversal(browsePath);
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
 * Run `render` (in a slot of `slots`, when given) and settle with it, or
 * reject with `SERVER_EXPORT_FAILED` once `ms` have passed since the call,
 * waiting for a slot included. A render still waiting then never starts; one
 * that started keeps its slot until it ends (mermaid-cli takes no time limit
 * and finishes in the background).
 */
async function renderWithin<T>(
  render: () => Promise<T>,
  ms: number,
  slots?: ConcurrencyLimit,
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
    return await Promise.race([
      slots ? slots.run(render, controller.signal) : render(),
      limit,
    ]);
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
  timeoutMs: number,
): Promise<Buffer | null> {
  try {
    return await renderPlantUmlLocally(jarPath, source, format, {
      policy: NARROWEST_RENDER_POLICY,
      timeoutMs,
    });
  } catch (err) {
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
    let render: () => Promise<Buffer | null>;
    if (body.type === 'plantuml') {
      const jarPath = requireJar();
      render = () => renderPlantUml(jarPath, source, format, timeoutMs);
    } else {
      requireChrome();
      render = () => renderMermaidSourceToBuffer(source, format);
    }
    // Only MCP-key calls take a slot (T11a): every /mcp tool call carries an
    // MCP key (a direct call with one counts too).
    const buffer = await renderWithin(
      render,
      timeoutMs,
      request.access?.identity?.kind === 'mcpKey' ? RENDER_SLOTS : undefined,
    );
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
