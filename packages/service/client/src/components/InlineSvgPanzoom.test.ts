import { afterEach, describe, expect, it, vi } from 'vitest';

// The page was opened from a share link.
vi.mock('@/lib/server', () => ({ pageCredential: { k: 'K' } }));

const { initInlineSvgPanzoom } = await import('./InlineSvgPanzoom');

/** An article holding one image. */
function article(src: string): HTMLElement {
  const el = document.createElement('article');
  el.innerHTML = `<p><img src="${src}" alt="d"></p>`;
  return el;
}

/** Let the fetch settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('initInlineSvgPanzoom (Decision 62)', () => {
  it(
    "shows a document's own SVG image as the server's sanitized html",
    {
      meta: {
        harm: 'access',
        catches: "A script in a document's own SVG picture runs on our page.",
      },
    },
    async () => {
      const fetch = vi.fn().mockResolvedValue(
        Response.json({
          type: 'svg',
          content:
            '<svg xmlns="http://www.w3.org/2000/svg"><rect id="raw"/></svg>',
          html: '<svg xmlns="http://www.w3.org/2000/svg"><rect id="clean"/></svg>',
        }),
      );
      vi.stubGlobal('fetch', fetch);
      const el = article('/api/raw/r/docs/d.svg');
      initInlineSvgPanzoom(el);
      await settle();
      const [url] = fetch.mock.calls[0] as [string];
      expect(url).toBe('/api/file/r/docs/d.svg?k=K');
      expect(el.querySelector('#clean')).not.toBeNull();
      expect(el.querySelector('#raw')).toBeNull();
    },
  );
});
