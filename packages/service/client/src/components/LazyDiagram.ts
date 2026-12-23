/**
 * Lazy-load embedded diagrams in markdown.
 *
 * Finds .embedded-diagram-lazy placeholders and fetches their rendered SVGs
 * via /api/diagram/:type/:hash.svg when they scroll into view.
 * After loading, initializes panzoom on the diagram. The placeholder's
 * attributes come from the document, so they are only ever shown as text.
 */
import { client } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';
import { normalizeSvg } from '@/lib/svg';

import { createPanzoomWrapper } from './panzoom';

/** An element with a class and, optionally, text (never markup). */
function element(tag: string, className: string, text?: string): HTMLElement {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

/** Show the loading state of a diagram of `type`. */
function showLoading(placeholder: HTMLElement, type: string): void {
  const loading = element('div', 'embedded-diagram-loading');
  loading.append(
    element('div', 'diagram-spinner'),
    element('span', '', `Rendering ${type} diagram…`),
  );
  placeholder.replaceChildren(loading);
}

/**
 * Initialize lazy diagram loading for all placeholders in the given article.
 * Returns a cleanup function.
 */
export function initLazyDiagrams(article: HTMLElement): () => void {
  const cleanups: (() => void)[] = [];
  const placeholders = article.querySelectorAll<HTMLDivElement>(
    '.embedded-diagram-lazy',
  );

  if (placeholders.length === 0) return () => undefined;

  for (const placeholder of placeholders) {
    showLoading(placeholder, placeholder.dataset.diagramType ?? 'diagram');
    void loadDiagram(placeholder, cleanups);
  }

  return () => {
    for (const cleanup of cleanups) cleanup();
  };
}

async function loadDiagram(
  placeholder: HTMLDivElement,
  cleanups: (() => void)[],
): Promise<void> {
  const type = placeholder.dataset.diagramType;
  const hash = placeholder.dataset.diagramHash;
  if (!type || !hash) return;

  try {
    if (type !== 'mermaid' && type !== 'plantuml')
      throw new Error(`Unknown diagram type: ${type}`);
    const bytes = await client.diagram({ type, hash: `${hash}.svg` });
    const svgText = new TextDecoder().decode(bytes);

    // Normalize SVG for responsive display
    const normalizedSvg = normalizeSvg(svgText);

    const container = document.createElement('div');
    container.className = 'embedded-diagram-rendered';
    container.dataset.type = type;
    container.innerHTML = normalizedSvg;

    // Preserve source mapping for block editing hover controls
    const copySourceAttrs = (target: HTMLElement) => {
      if (placeholder.dataset.sourceStart)
        target.setAttribute(
          'data-source-start',
          placeholder.dataset.sourceStart,
        );
      if (placeholder.dataset.sourceEnd)
        target.setAttribute('data-source-end', placeholder.dataset.sourceEnd);
    };

    const svg = container.querySelector('svg');
    if (!svg) {
      copySourceAttrs(container);
      placeholder.replaceWith(container);
      return;
    }

    // Use shared panzoom wrapper
    const { wrapper, initPanzoom, cleanup } = createPanzoomWrapper(
      svg,
      container,
      {
        wrapperExtraClass: 'embedded-diagram-panzoom',
      },
    );

    copySourceAttrs(wrapper);
    placeholder.replaceWith(wrapper);
    initPanzoom();
    cleanups.push(cleanup);
  } catch (err) {
    const message = errorMessage(err, 'Unknown error');
    const label = type
      ? type.charAt(0).toUpperCase() + type.slice(1)
      : 'Diagram';
    const retries = Number(placeholder.dataset.retryCount ?? '0');
    const error = element('div', 'embedded-diagram-error');
    error.dataset.type = type;
    error.append(
      element(
        'div',
        'diagram-error-label',
        `${label} render failed: ${message}`,
      ),
    );
    if (retries > 0)
      error.append(
        element(
          'div',
          'diagram-reload-hint',
          'Still failing? Try reloading the page — the diagram source may have changed.',
        ),
      );
    const retryBtn = element('button', 'diagram-retry-btn', 'Retry');
    error.append(retryBtn);
    placeholder.replaceChildren(error);

    retryBtn.addEventListener('click', () => {
      placeholder.dataset.retryCount = String(retries + 1);
      showLoading(placeholder, type);
      void loadDiagram(placeholder, cleanups);
    });
  }
}
