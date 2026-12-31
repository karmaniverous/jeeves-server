/**
 * The breadcrumbs of a file or folder, as its reader can follow them: an insider's lead along the address they used, or the one they are shown when that address isn't theirs (a link from someone with other roots); an outsider's stay under the path that was shared.
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';

import { addressesFor, rootFirst } from '../../auth/listedRoots.js';
import { filterBreadcrumbsForOutsider } from '../../util/breadcrumbs.js';
import {
  breadcrumbParts,
  fsPathToUrl,
  type RootEntry,
} from '../../util/platform.js';

/**
 * The breadcrumbs of a page.
 *
 * @param request - The request.
 * @param resolved - The page's file system path.
 * @param reqPath - The browse path it was asked for by.
 * @param roots - The roots.
 * @param isDirectoryView - Whether the page is a folder's.
 * @returns The breadcrumbs, from root to leaf.
 */
export function breadcrumbsFor(
  request: FastifyRequest,
  resolved: string,
  reqPath: string,
  roots: RootEntry[],
  isDirectoryView: boolean,
): { label: string; path: string }[] {
  const isInsider = request.accessMode === 'insider';
  const address = isInsider
    ? addressesFor(roots, request.scopes ?? [])(resolved, reqPath)
    : null;
  return filterBreadcrumbsForOutsider(
    breadcrumbParts(
      address ?? fsPathToUrl(resolved, rootFirst(roots, reqPath)),
    ),
    isInsider,
    request.authMatchedPath ?? null,
    isDirectoryView,
  );
}
