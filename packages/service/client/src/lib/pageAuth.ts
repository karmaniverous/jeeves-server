/**
 * The page's credential: the share-link parameters of the URL the SPA was
 * opened with (`k`, or the legacy `key`, plus `exp`, `d`, `dirs`, `s`), as
 * the SDK's share credential and as the auth suffix SPA routes carry. Pure.
 */

import {
  type ServerAuth,
  type ShareCredential,
  withShareCredential,
} from '@karmaniverous/jeeves-server-sdk';

/** Share parameters beside the key, in the order route links carry them. */
const SHARE_FIELDS = ['d', 'dirs', 's', 'exp'] as const;

/**
 * The share credential in a page's query string: the URL key (`k`, falling
 * back to the legacy `key`) and the share parameters present.
 *
 * @param search - The page's query string (`window.location.search`).
 * @returns The credential, or `undefined` when the page has no URL key.
 */
export function pageShareCredential(
  search: string,
): ShareCredential | undefined {
  const params = new URLSearchParams(search);
  const k = [params.get('k'), params.get('key')].find(Boolean);
  if (!k) return undefined;
  const credential: ShareCredential = { k };
  for (const field of SHARE_FIELDS) {
    const value = params.get(field);
    if (value !== null) credential[field] = value;
  }
  return credential;
}

/**
 * How the SPA authenticates its API calls: the share credential when the
 * page was opened from a share link, else the browser session.
 *
 * @param share - The page's share credential, if any.
 * @returns The SDK credential.
 */
export function pageAuth(share: ShareCredential | undefined): ServerAuth {
  return share ? { share } : { session: true };
}

/**
 * The auth query an SPA route link carries so it still works when refreshed
 * or copied: the URL key as `k` plus the share parameters. Empty when the
 * page has no key.
 *
 * @param search - The page's query string.
 * @returns The query, without `?`.
 */
export function buildAuthSuffix(search: string): string {
  const share = pageShareCredential(search);
  if (!share) return '';
  const params = new URLSearchParams({ k: share.k });
  for (const field of SHARE_FIELDS) {
    const value = share[field];
    if (value !== undefined) params.set(field, value);
  }
  return params.toString();
}

/**
 * The SPA route of a browse path as in-app links build it: under a share
 * link it keeps the page's auth query ({@link buildAuthSuffix}), so the
 * linked page still opens when refreshed or copied (#297, #299); session
 * browsing gets a bare route.
 *
 * @param browsePath - The browse path, without a leading slash.
 * @param search - The current page's query string.
 * @returns The route.
 */
export function browseRoute(browsePath: string, search: string): string {
  const auth = buildAuthSuffix(search);
  const route = `/browse/${browsePath}`;
  return auth ? `${route}?${auth}` : route;
}

/**
 * A URL with the page's share credential added (parameters the URL already
 * carries are kept), for fetches outside the SDK such as embedded images.
 *
 * @param url - Any URL.
 * @param share - The page's share credential, if any.
 * @returns The URL, unchanged without a credential.
 */
export function withPageCredential(
  url: string,
  share: ShareCredential | undefined,
): string {
  return share ? withShareCredential(url, share) : url;
}

/**
 * The raw-content URL of a browse path as the page uses it (an image's
 * `src`, a binary's download link): `/api/raw/<path>` with the page's share
 * credential, so it opens for an outsider viewing a share link.
 *
 * @param reqPath - The browse path, as in the page URL.
 * @param share - The page's share credential, if any.
 * @returns The URL.
 */
export function pageRawUrl(
  reqPath: string,
  share: ShareCredential | undefined,
): string {
  return withPageCredential(`/api/raw/${reqPath}`, share);
}
