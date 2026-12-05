/**
 * Shared CodeMirror 6 mount function with unified toolbar.
 * Used by both CodeViewer (React) and codeBlockCm6 (vanilla DOM).
 */
import { Check, Copy, createElement } from 'lucide';

import { getLanguageExtension, loadCodeMirror } from '@/lib/codemirror';

/** File extensions that default to word-wrap ON (plain text, not code). */
const WRAP_DEFAULT_EXTENSIONS = new Set(['txt', 'log', 'csv']);

/** Determine whether a file extension should default to word-wrap ON. */
export function shouldDefaultWrap(ext: string): boolean {
  return ext === '' || WRAP_DEFAULT_EXTENSIONS.has(ext.toLowerCase());
}

interface MountOptions {
  defaultWrap?: boolean;
  theme: 'light' | 'dark';
  /** What the copy button copies when it isn't the shown text (a masked secret shown, the real one copied). */
  copyText?: string;
}

function createIcon(
  iconData: Parameters<typeof createElement>[0],
  size = 14,
): SVGSVGElement {
  return createElement(iconData, {
    width: size,
    height: size,
  }) as unknown as SVGSVGElement;
}

/** The paths of the icons drawn inline (their lucide d.ts exports are not resolvable by tsc -b). */
const WRAP_PATHS = [
  'm16 16-3 3 3 3',
  'M3 12h14.5a1 1 0 0 1 0 7H13',
  'M3 19h6',
  'M3 5h18',
];
const CROSS_PATHS = ['M18 6 6 18', 'm6 6 12 12'];

/** An inline SVG icon of the given paths, drawn as lucide draws its own. */
function createPathIcon(paths: readonly string[], size = 14): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const d of paths) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** The copy button's name, and what it is called after a refused copy. */
const COPY_TITLE = 'Copy to clipboard';
const COPY_FAILED_TITLE = 'Copy failed';

/** How long the copy button shows its outcome (ms). */
const COPY_OUTCOME_MS = 1500;

/** Build the toolbar DOM with wrap-toggle and copy buttons. */
function createToolbar(
  initialWrap: boolean,
  text: string,
): { toolbar: HTMLDivElement; wrapBtn: HTMLButtonElement } {
  const toolbar = document.createElement('div');
  toolbar.className = 'cm6-toolbar';

  const wrapBtn = document.createElement('button');
  wrapBtn.className = initialWrap
    ? 'cm6-toolbar-btn cm6-toolbar-btn-active'
    : 'cm6-toolbar-btn';
  wrapBtn.title = 'Toggle word wrap';
  wrapBtn.appendChild(createPathIcon(WRAP_PATHS));
  toolbar.appendChild(wrapBtn);

  const copyBtn = document.createElement('button');
  copyBtn.className = 'cm6-toolbar-btn';
  copyBtn.title = COPY_TITLE;
  copyBtn.appendChild(createIcon(Copy));
  toolbar.appendChild(copyBtn);

  copyBtn.addEventListener('click', () => {
    /** Show the outcome for a moment: its icon, and its name when it failed. */
    const show = (outcome: SVGSVGElement, color: string, title: string) => {
      outcome.style.color = color;
      copyBtn.replaceChildren(outcome);
      copyBtn.title = title;
      setTimeout(() => {
        copyBtn.replaceChildren(createIcon(Copy));
        copyBtn.title = COPY_TITLE;
      }, COPY_OUTCOME_MS);
    };
    navigator.clipboard.writeText(text).then(
      () => {
        show(createIcon(Check), '#4ade80', COPY_TITLE);
      },
      () => {
        show(createPathIcon(CROSS_PATHS), '#f87171', COPY_FAILED_TITLE);
      },
    );
  });

  return { toolbar, wrapBtn };
}

/**
 * Mount a CodeMirror 6 read-only editor with a unified toolbar into `container`.
 * The container will have the `cm6-code-wrapper` class added so CSS hover rules apply.
 * Returns a Promise that resolves to a cleanup function that destroys the editor and removes its toolbar (a container mounted again must not keep the old copy button, which copies the old text).
 */
export async function mountCm6(
  container: HTMLElement,
  text: string,
  ext: string,
  options: MountOptions,
): Promise<() => void> {
  try {
    const { EditorView, EditorState, Compartment, basicSetup, oneDark } =
      await loadCodeMirror();
    const langExt = await getLanguageExtension(ext);

    // Guard: container may have been removed from the DOM while we were loading
    if (!container.isConnected) return () => undefined;

    // Mark the container so CSS hover rules apply
    container.classList.add('cm6-code-wrapper');

    // ── toolbar ─────────────────────────────────────────────────────────────
    const initialWrap = options.defaultWrap ?? false;
    const { toolbar, wrapBtn } = createToolbar(
      initialWrap,
      options.copyText ?? text,
    );
    let isWrapped = initialWrap;
    container.appendChild(toolbar);

    // ── CodeMirror editor ────────────────────────────────────────────────────
    const wrapCompartment = new Compartment();

    const extensions = [
      basicSetup,
      EditorState.readOnly.of(true),
      EditorView.editable.of(false),
      wrapCompartment.of(isWrapped ? EditorView.lineWrapping : []),
      // Theme must precede custom overrides so our styles win
      ...(options.theme === 'dark' ? [oneDark] : []),
      EditorView.theme({
        '&': {
          fontSize: '14px',
          borderRadius: '0.5rem',
          overflow: 'hidden',
          border: '1px solid var(--color-border)',
        },
        '.cm-scroller': { overflow: 'auto' },
        '.cm-content': {
          fontFamily: "'JetBrains Mono', 'Fira Code', 'Consolas', monospace",
          padding: '0.75rem 0',
        },
        '.cm-gutters': {
          fontFamily: "'JetBrains Mono', 'Fira Code', 'Consolas', monospace",
          backgroundColor: 'var(--color-muted)',
          borderRight: '1px solid var(--color-border)',
          color: 'var(--color-muted-foreground)',
        },
        '&.cm-editor': {
          backgroundColor: 'var(--color-muted)',
        },
        '.cm-cursor': { display: 'none' },
        '.cm-activeLineGutter': { backgroundColor: 'transparent' },
        '.cm-activeLine': { backgroundColor: 'transparent' },
      }),
    ];

    if (langExt) extensions.push(langExt);

    const state = EditorState.create({ doc: text, extensions });
    const view = new EditorView({ state, parent: container });

    // ── toolbar event handlers ───────────────────────────────────────────────
    wrapBtn.addEventListener('click', () => {
      isWrapped = !isWrapped;
      view.dispatch({
        effects: wrapCompartment.reconfigure(
          isWrapped ? EditorView.lineWrapping : [],
        ),
      });
      wrapBtn.classList.toggle('cm6-toolbar-btn-active', isWrapped);
    });

    return () => {
      view.destroy();
      toolbar.remove();
    };
  } catch {
    // If CM6 fails to load, show plain pre/code fallback
    container.innerHTML = `<pre class="hljs rounded-lg overflow-x-auto text-sm border border-border p-4 bg-muted text-foreground"><code>${escapeHtml(text)}</code></pre>`;
    return () => undefined;
  }
}
