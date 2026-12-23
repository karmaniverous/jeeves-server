/**
 * Post-processes a rendered markdown article to add Panzoom to embedded SVG images.
 *
 * Finds <img> elements with .svg sources on this server, fetches the
 * server's sanitized rendering of each (`/api/file` `html`, Decision 62),
 * and replaces them with interactive Panzoom containers with fullscreen
 * support. Other images (another origin, `data:`) stay images: an image
 * runs no script, and the page's share credential never leaves the server.
 */
import type { FileContent } from '@/lib/apiTypes';
import { withPageCredential } from '@/lib/pageAuth';
import { pageCredential } from '@/lib/server';

import { createPanzoomWrapper } from './panzoom';

/** Prefix of raw-file URLs. */
const RAW_PREFIX = '/api/raw/';

/**
 * The `fileContent` URL of an image's file on this server.
 *
 * @param src - The image's `src`.
 * @returns `/api/file/<path>?<query>` for a same-origin `/api/raw/` URL
 *   (without `raw` or `download`), else `null` (a URL that doesn't
 *   parse included).
 */
function fileContentUrl(src: string): string | null {
  if (!URL.canParse(src, window.location.href)) return null;
  const url = new URL(src, window.location.href);
  if (url.origin !== window.location.origin) return null;
  if (!url.pathname.startsWith(RAW_PREFIX)) return null;
  url.searchParams.delete('raw');
  url.searchParams.delete('download');
  return `/api/file/${url.pathname.slice(RAW_PREFIX.length)}${url.search}`;
}

export function initInlineSvgPanzoom(article: HTMLElement): () => void {
  const cleanups: (() => void)[] = [];
  const imgs = Array.from(
    article.querySelectorAll<HTMLImageElement>('img'),
  ).filter((img) => /\.svg(\?|&|$)/i.test(img.getAttribute('src') ?? ''));

  for (const img of imgs) {
    const fileUrl = fileContentUrl(img.getAttribute('src') ?? '');
    if (!fileUrl) continue;

    // Create a temporary placeholder
    const placeholder = document.createElement('div');
    placeholder.className =
      'inline-svg-panzoom relative bg-white rounded-lg border border-border overflow-hidden my-4';
    placeholder.style.cursor = 'grab';
    placeholder.innerHTML =
      '<div class="overflow-hidden w-full min-h-[200px]"><div class="flex items-center justify-center p-4">Loading SVG…</div></div>';

    img.parentElement?.replaceChild(placeholder, img);

    // Fetch SVG content and init Panzoom
    fetch(withPageCredential(fileUrl, pageCredential))
      .then((r) => {
        if (!r.ok) throw new Error(`Failed to fetch SVG: ${String(r.status)}`);
        return r.json() as Promise<FileContent>;
      })
      .then(({ html }) => {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = html ?? '';
        const svg = tempDiv.querySelector('svg');
        if (!svg) throw new Error('No SVG element found');

        const { wrapper, initPanzoom, cleanup } = createPanzoomWrapper(
          svg,
          placeholder,
          {
            wrapperExtraClass: 'inline-svg-panzoom',
            viewportMinHeight: '200px',
          },
        );

        placeholder.replaceWith(wrapper);
        initPanzoom();
        cleanups.push(cleanup);
      })
      .catch(() => {
        // Fallback: put the img back
        placeholder.replaceWith(img);
      });
  }

  return () => {
    for (const cleanup of cleanups) cleanup();
  };
}
