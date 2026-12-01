/**
 * Embedded diagram support for Mermaid and PlantUML code blocks in markdown.
 *
 * Strategy: parseMarkdown() calls registerDiagram() which records the
 * source in the diagram registry and returns a placeholder div. The client
 * lazily fetches rendered SVGs via GET /api/diagram/:type/:hash.svg, which
 * renders on-demand and caches.
 *
 * PlantUML that reads other files resolves relative paths against the
 * folder of the document it is embedded in (#287); that folder is part of
 * its hash, so the same source in two folders never shares a render. The
 * hash also names the {@link RenderPolicy} of the request that registered
 * it (a PlantUML hash is keyed, so it can't be computed from the source),
 * and a render runs at the narrower of that policy and the asking
 * request's.
 *
 * For PDF/DOCX export (server-side rendering), renderEmbeddedDiagrams()
 * replaces placeholders with inline SVGs.
 */

import { escapeHtml } from '../auth/pageShell.js';
import {
  diagramKey,
  getOrRenderDiagram,
  includeDirOf,
} from './diagramCache.js';
import {
  type DiagramSource,
  recallDiagramSource,
  rememberDiagramSource,
} from './diagramRegistry.js';
import { renderMermaidFromSource } from './mermaid.js';
import { renderPlantUmlFromSource } from './plantuml.js';
import { narrowerPolicy, type RenderPolicy } from './renderPolicy.js';

/** Placeholder format used by the markdown renderer */
const PLACEHOLDER_RE = /<!--DIAGRAM:(mermaid|plantuml):([a-f0-9]{64})-->/g;

/**
 * Register a diagram source and return a placeholder HTML div.
 * Called synchronously from the marked renderer.
 *
 * @param type - The engine.
 * @param source - The diagram source.
 * @param contextDir - The folder of the document it is embedded in.
 * @param policy - The registering request's render policy.
 * @returns The placeholder.
 */
export function registerDiagram(
  type: 'mermaid' | 'plantuml',
  source: string,
  contextDir: string | undefined,
  policy: RenderPolicy,
): string {
  const includeDir = includeDirOf(type, contextDir);
  const hash = diagramKey(type, source, includeDir, policy);
  rememberDiagramSource(hash, { source, contextDir: includeDir, policy });

  // Emit a client-side placeholder that the LazyDiagram component will hydrate
  return `<div class="embedded-diagram-lazy" data-diagram-type="${type}" data-diagram-hash="${hash}"><!--DIAGRAM:${type}:${hash}--></div>\n`;
}

/**
 * Render a diagram to SVG (with cache). Used by the /api/diagram endpoint.
 *
 * @param type - The engine.
 * @param entry - The registered source, include folder and policy.
 * @param asker - The asking request's render policy: the render runs at the
 *   narrower of it and the registered one.
 * @returns The SVG, or null when the render failed.
 */
export async function renderDiagramToSvg(
  type: string,
  { source, contextDir, policy: registered = 'unrestricted' }: DiagramSource,
  asker: RenderPolicy,
): Promise<string | null> {
  const policy = narrowerPolicy(registered, asker);
  try {
    return await getOrRenderDiagram(
      diagramKey(type, source, contextDir, policy),
      () => {
        if (type === 'mermaid') return renderMermaidFromSource(source);
        if (type === 'plantuml')
          return renderPlantUmlFromSource(source, contextDir, policy);
        return null;
      },
    );
  } catch (err) {
    console.error(
      `[embeddedDiagrams] ${type} render failed:`,
      (err as Error).message,
    );
    return null;
  }
}

/**
 * Replace all diagram placeholders in rendered HTML with inline SVGs.
 * Used for PDF/DOCX export where client-side lazy loading isn't available.
 *
 * @param html - The rendered Markdown.
 * @param policy - The requester's render policy.
 * @returns The HTML with each diagram rendered (or its error block).
 */
export async function renderEmbeddedDiagrams(
  html: string,
  policy: RenderPolicy,
): Promise<string> {
  const matches = [...html.matchAll(PLACEHOLDER_RE)];
  if (matches.length === 0) return html;

  let result = html;
  for (const match of matches) {
    const [placeholder, type, hash] = match;
    const entry = recallDiagramSource(hash);
    if (!entry?.source) continue;

    const svg = await renderDiagramToSvg(type, entry, policy);

    if (svg) {
      const wrapped = `<div class="embedded-diagram-rendered" data-type="${type}">${svg}</div>`;
      // A replacer function: `$'`, `$&`… in the SVG stay as they are.
      result = result.replace(placeholder, () => wrapped);
    } else {
      const escaped = escapeHtml(entry.source);
      const errorBlock = `<div class="embedded-diagram-error" data-type="${type}"><div class="diagram-error-label">${type} render failed</div><pre class="hljs"><code>${escaped}</code></pre></div>`;
      result = result.replace(placeholder, () => errorBlock);
    }
  }

  return result;
}
