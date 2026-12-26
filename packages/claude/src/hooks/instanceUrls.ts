/**
 * Finds the instance's URLs in text (a prompt, a command, a fetch's URL) and reads what they are: a signed link, or a page with a browse path. Pure.
 *
 * @packageDocumentation
 */

import type { InstanceFile } from '../contracts/instanceFile.js';

/** An absolute URL in text, up to whitespace, a quote or a bracket. */
const URL_IN_TEXT = /https?:\/\/[^\s'"`<>()[\]{}]+/gi;

/**
 * The URLs on the instance's host in a text. `URL` gives the host in lower
 * case; the instance's is lowered to match.
 *
 * @param text - The text.
 * @param instance - The instance file.
 * @returns The URLs, in order.
 */
export const instanceUrls = (text: string, instance: InstanceFile): URL[] =>
  [...text.matchAll(URL_IN_TEXT)].flatMap((match) => {
    const url = URL.parse(match[0].replace(/[.,;:!?]+$/, ''));
    return url?.host === instance.publicHost.toLowerCase() ? [url] : [];
  });

/** The routes that download a file: raw files, exports, and jeeves-tools or `jeeves-admin`. */
const DOWNLOAD_ROUTES = [
  '/api/raw/',
  '/api/export/',
  '/api/mermaid-export/',
  '/api/plantuml-export/',
  '/jeeves-tools/',
];

/**
 * Whether a URL downloads a file. An MCP key opens it as a bearer token, so a
 * shell can fetch it without a signed link (server Decision 231).
 *
 * @param url - The URL.
 * @returns Whether it does.
 */
export const isDownload = (url: URL): boolean =>
  DOWNLOAD_ROUTES.some((route) => url.pathname.startsWith(route));

/**
 * Whether a URL is a signed link the server's instructions tell Claude to
 * fetch: a download with its key, or an upload link (Decision 43).
 *
 * @param url - The URL.
 * @returns Whether it is.
 */
export const isSignedLink = (url: URL): boolean =>
  (isDownload(url) || url.pathname.startsWith('/api/upload/')) &&
  (url.searchParams.get('k') ?? '') !== '';

/** The routes whose path after the prefix is a browse path. */
const PAGE_ROUTES = ['/browse/', '/api/raw/'];

/**
 * The browse path a page or raw URL shows.
 *
 * @param url - The URL.
 * @returns The browse path, or `null` for another route.
 */
export const browsePathOf = (url: URL): string | null => {
  const route = PAGE_ROUTES.find((prefix) => url.pathname.startsWith(prefix));
  if (route === undefined) return null;
  const rest = url.pathname.slice(route.length).replace(/\/+$/, '');
  if (rest === '') return null;
  try {
    return decodeURIComponent(rest);
  } catch {
    return rest;
  }
};
