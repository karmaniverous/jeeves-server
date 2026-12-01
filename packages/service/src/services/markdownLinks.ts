/**
 * Where a Markdown document's links lead (Decision 75): the links written in it, found as the web view renders them (Markdown links and autolinks, raw HTML anchors, and filesystem paths under a root, #293), and each one's target resolved as the browser resolves it against the document's page URL (`/browse/<path>`), to a browse path. Pure apart from the path-link plugin's existence checks.
 *
 * @packageDocumentation
 */

import * as cheerio from 'cheerio';
import type { Token } from 'markdown-it';
import MarkdownIt from 'markdown-it';

import { hasTraversalSegment } from '../routes/api/contentRoute.js';
import { encodeUrlPath, type RootEntry } from '../util/platform.js';
import { parseFrontMatter } from './frontMatter.js';
import { pathLinks } from './pathLinks.js';

/** Options of {@link writtenLinks}: as the web view renders path links. */
export interface WrittenLinksOptions {
  /** Roots filesystem paths in prose must lie under (#293). */
  linkPathRoots: RootEntry[];
  /** The platform paths are written for. */
  platform: NodeJS.Platform;
}

/** One link written in a document. */
export interface WrittenLink {
  /** The link as written (for a filesystem path, the path). */
  written: string;
  /** The href the web view gives it (for a filesystem path, its page). */
  href: string;
}

/** An origin no document can name, to resolve relative links against. */
const BASE_ORIGIN = 'http://document.invalid';

/** Route prefixes that lead to a path: the page and the file's bytes. */
const PATH_PREFIXES = ['/browse/', '/api/raw/'];

/**
 * The `href`s of the raw HTML anchors in an HTML fragment.
 *
 * @param html - A raw HTML block or inline tag.
 * @returns Their `href`s.
 */
const htmlHrefs = (html: string): string[] =>
  cheerio
    .load(html)('a[href]')
    .toArray()
    .map((a) => a.attribs['href'] ?? '');

/**
 * The link targets written in one token stream level.
 *
 * @param tokens - Tokens (blocks, or an inline token's children).
 * @returns Each link as written and as the web view links it.
 */
function tokenLinks(tokens: Token[]): WrittenLink[] {
  return tokens.flatMap((token): WrittenLink[] => {
    if (token.type === 'link_open') {
      const href = String(token.attrGet('href') ?? '');
      const meta = token.meta as { written?: string } | null;
      return [{ written: meta?.written ?? href, href }];
    }
    if (token.type === 'html_inline' || token.type === 'html_block')
      return htmlHrefs(token.content).map((href) => ({ written: href, href }));
    return token.children ? tokenLinks(token.children) : [];
  });
}

/**
 * The links written in a Markdown document, once each, in document order.
 *
 * @param markdown - The document's source (front matter included).
 * @param options - How path links are found.
 * @returns Each link as written and as the web view links it.
 */
export function writtenLinks(
  markdown: string,
  options: WrittenLinksOptions,
): WrittenLink[] {
  const md = new MarkdownIt({ html: true });
  md.use(pathLinks, {
    roots: options.linkPathRoots,
    platform: options.platform,
  });
  const { body } = parseFrontMatter(markdown);
  const seen = new Set<string>();
  return tokenLinks(md.parse(body, {})).filter(({ written }) => {
    if (!written || seen.has(written)) return false;
    seen.add(written);
    return true;
  });
}

/**
 * The browse path a link leads to, resolved as a browser resolves it on
 * the document's page: relative to `/browse/<document path>`, through the
 * page and raw routes, on this server only.
 *
 * @param href - The link as written.
 * @param documentPath - The document's browse path (no leading slash).
 * @param origin - The server's public origin; links to it count as local.
 * @returns The browse path with a leading slash, or `null` for an anchor,
 *   an external link or one that leads to no path.
 */
export function linkTarget(
  href: string,
  documentPath: string,
  origin: string | null,
): string | null {
  if (href.startsWith('#')) return null;
  let url: URL;
  try {
    url = new URL(
      href,
      `${BASE_ORIGIN}/browse${encodeUrlPath('/' + documentPath)}`,
    );
  } catch {
    return null;
  }
  const local =
    url.origin === BASE_ORIGIN ||
    (origin !== null && url.origin === new URL(origin).origin);
  const prefix = PATH_PREFIXES.find((p) => url.pathname.startsWith(p));
  if (!local || !prefix) return null;
  let target: string;
  try {
    target = decodeURIComponent(url.pathname.slice(prefix.length - 1));
  } catch {
    return null;
  }
  target = target.replace(/\/+$/, '');
  if (hasTraversalSegment(target)) return null;
  return target === '' ? null : target;
}
