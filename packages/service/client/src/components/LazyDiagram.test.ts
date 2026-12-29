import { afterEach, describe, expect, it, vi } from 'vitest';

import { initLazyDiagrams } from './LazyDiagram';

/** Let the placeholder's fetch settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('initLazyDiagrams with a planted diagram type', () => {
  it(
    'shows the type as text, loading and failed, never as markup',
    {
      meta: {
        harm: 'access',
        catches:
          "A document's diagram can carry a script that runs on our page.",
      },
    },
    async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(new Response('{}', { status: 502 })),
      );
      const el = document.createElement('article');
      el.innerHTML =
        '<div class="embedded-diagram-lazy" data-diagram-type="&lt;img id=&quot;x&quot; src=&quot;y&quot;&gt;" data-diagram-hash="abc"></div>';
      // Every element ever added, including the loading state the unknown
      // type's error replaces at once.
      const observer = new MutationObserver(() => undefined);
      observer.observe(el, { childList: true, subtree: true });
      const added = () =>
        observer
          .takeRecords()
          .flatMap((r) => [...r.addedNodes])
          .filter((n): n is Element => n instanceof Element)
          .flatMap((n) => [n, ...n.querySelectorAll('*')]);
      initLazyDiagrams(el);
      const first = added();
      expect(first.some((n) => n.tagName === 'IMG')).toBe(false);
      expect(first.map((n) => n.textContent).join('|')).toContain(
        'Rendering <img id="x" src="y"> diagram',
      );
      await settle();
      expect(el.querySelector('img')).toBeNull();
      expect(el.querySelector('.diagram-error-label')?.textContent).toContain(
        '<img id="x" src="y"> render failed',
      );
      el.querySelector<HTMLElement>('.diagram-retry-btn')!.click();
      expect(added().some((n) => n.tagName === 'IMG')).toBe(false);
      observer.disconnect();
    },
  );
});
