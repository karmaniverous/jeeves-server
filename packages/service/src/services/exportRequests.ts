/**
 * What the exporter's browser may ask this server for (#295, Decision 231). The page is opened with the server's own key, which reads everything, so its requests are held to the caller: a file outside what the caller may read is refused, as the caller's own browser would be, and a caller whose diagrams include no local file has every request say so ({@link RESTRICTED_RENDER_HEADER}). Pure but for the page it is given.
 *
 * @packageDocumentation
 */

import type { Page } from 'puppeteer-core';

import { type RenderPolicy, RESTRICTED_RENDER_HEADER } from './renderPolicy.js';

/** The caller's limits on an export, and the key it renders with. */
export interface ExportRequestOptions {
  /** The page to print. */
  url: string;
  /** Internal auth key appended to `/api/raw/` sub-resource requests. */
  authKey?: string;
  /** The render policy of the page's diagrams (unrestricted without one). */
  renderPolicy?: RenderPolicy;
  /**
   * Whether the caller may read a browse path (leading `/`); every path
   * without one.
   */
  mayRead?: (urlPath: string) => boolean;
}

/** The raw route, whose requests need the key added. */
const RAW_PREFIX = '/api/raw/';

/**
 * The routes that give a file's content, held to the caller. Only raw gets the
 * key here; the client adds the page's own to `/api/file`. Another route the
 * client comes to fetch content from with that credential belongs here too.
 */
const FILE_PREFIXES = [RAW_PREFIX, '/api/file/', '/api/image/'];

/**
 * The browse path of the file a request asks for.
 *
 * @param pathname - The URL's path.
 * @returns The path, `null` for one that can't be decoded, or `undefined`
 *   for a request that isn't for a file.
 */
function filePathOf(pathname: string): string | null | undefined {
  const prefix = FILE_PREFIXES.find((p) => pathname.startsWith(p));
  if (prefix === undefined) return undefined;
  try {
    // The server reads an empty segment as none.
    return `/${decodeURIComponent(pathname.slice(prefix.length))}`.replace(
      /\/{2,}/g,
      '/',
    );
  } catch {
    return null;
  }
}

/**
 * Intercept the page's requests to its own origin: raw files get the auth
 * key, a file the caller may not read is answered 403, and under a
 * restricted policy every request says so. Other origins get neither.
 *
 * Must be called **before** `page.goto()` so the interception is active
 * when the browser fetches sub-resources (images, etc.).
 *
 * @param page - The page.
 * @param options - See {@link ExportRequestOptions}; without `authKey`
 *   nothing is intercepted.
 */
export async function setupAuthInterception(
  page: Page,
  { url: pageUrl, authKey, renderPolicy, mayRead }: ExportRequestOptions,
): Promise<void> {
  if (!authKey) return;
  const allowedOrigin = new URL(pageUrl).origin;
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const url = URL.parse(req.url());
    if (url?.origin !== allowedOrigin) {
      void req.continue();
      return;
    }
    const filePath = filePathOf(url.pathname);
    if (
      filePath === null ||
      (filePath !== undefined && mayRead?.(filePath) === false)
    ) {
      void req.respond({ status: 403 });
      return;
    }
    const raw = url.pathname.startsWith(RAW_PREFIX);
    if (raw) url.searchParams.set('k', authKey);
    void req.continue({
      ...(raw ? { url: url.toString() } : {}),
      ...(renderPolicy === 'restricted'
        ? { headers: { ...req.headers(), [RESTRICTED_RENDER_HEADER]: '1' } }
        : {}),
    });
  });
}
