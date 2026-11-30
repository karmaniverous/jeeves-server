/**
 * Link rewriting for a plain path or tree share (no deep-share params,
 * #299): the outsider's key covers the shared path and everything under
 * it, so a link in the rendered document to a page under it carries the
 * page's own credential, and opens. Links elsewhere are left as written;
 * embedded images get path keys as before.
 *
 * @packageDocumentation
 */

import * as cheerio from 'cheerio';

import { encodeUrlPath } from '../util/platform.js';
import { withCredentialQuery } from '../util/shareQuery.js';
import {
  linkTarget,
  rewriteImageAuth,
  UNTOUCHED_HREF,
} from './deepShareLinks.js';
import { normalizeTargetPath } from './deepShareStack.js';

/** The share a page was opened with. */
export interface PathShare {
  /** The seed that signed the key (for image keys). */
  seed: string;
  /** The page's URL path (`/root/dir/a.md`). */
  currentPath: string;
  /** The path the key was made for: the page or an ancestor (`''` for all). */
  sharedPath: string;
  /** The page's credential query (`k=…`, with `exp` when set); without one, only images are rewritten. */
  credential?: string;
}

/** Whether a share of `sharedPath` covers `target`. */
function covers(sharedPath: string, target: string): boolean {
  return (
    sharedPath === '' ||
    target === sharedPath ||
    target.startsWith(`${sharedPath}/`)
  );
}

/** The decoded, normalised content path of a raw URL, or `null`. */
function rawPathOf(href: string): string | null {
  return normalizeTargetPath(
    '/' + href.slice('/api/raw/'.length).split(/[?#]/)[0],
  );
}

/**
 * Rewrite a rendered document's links and images for a plain share.
 *
 * @param html - The rendered HTML.
 * @param share - The share the page was opened with.
 * @returns The HTML.
 */
export function rewriteLinksForPathShare(
  html: string,
  share: PathShare,
): string {
  const $ = cheerio.load(html, null, false);
  const { credential } = share;
  $('a').each((_i, el) => {
    const href = $(el).attr('href');
    if (!credential || !href || UNTOUCHED_HREF.test(href)) return;

    if (href.startsWith('/api/raw/')) {
      const rawPath = rawPathOf(href);
      if (rawPath && covers(share.sharedPath, rawPath))
        $(el).attr('href', withCredentialQuery(href, credential));
      return;
    }

    const { targetPath, suffix } = linkTarget(href, share.currentPath);
    const target = normalizeTargetPath(targetPath);
    if (!target || !covers(share.sharedPath, target)) return;
    $(el).attr(
      'href',
      withCredentialQuery(
        `/browse${encodeUrlPath(target)}${suffix}`,
        credential,
      ),
    );
  });
  rewriteImageAuth($, share.seed);
  return $.html();
}
