/**
 * Maps a request matched to a catalog entry to the filesystem content path it addresses, for access and scope checks: the `*` value (as Fastify decoded it) of a content or navigation entry, or the entry's fixed `contentPath`; and the rules on how a path is spelt (no `..`; empty segments collapsed, or refused on the file and folder operations). Pure functions; no I/O.
 *
 * @packageDocumentation
 */

import type { ServerEntryName } from '@karmaniverous/jeeves-server-core';

import type { CatalogMatch } from '../../api/catalogMatch.js';
import { InvalidPath } from '../../api/errors.js';
import { hasContentPath, type RouteAccess } from '../../api/routeAccess.js';
import { hasTraversalSegment } from '../../util/pathTraversal.js';

/** The content path a request addresses. */
export interface ContentRoute {
  /** Decoded content path (`/` for the root). */
  path: string;
}

/**
 * The content path of a request to a catalog entry.
 *
 * @param match - The matched entry and its decoded `*` value.
 * @param access - The entry's access.
 * @returns The content path, or null for entries that address none.
 */
export function parseContentRoute(
  match: CatalogMatch,
  access: RouteAccess,
): ContentRoute | null {
  if (!hasContentPath(access)) return null;
  if (access.contentPath) return { path: access.contentPath };
  return { path: `/${match.wildcard ?? ''}` };
}

/**
 * Refuse a path with a `..` segment ({@link hasTraversalSegment}).
 *
 * @param contentPath - The decoded path (route or request body).
 * @throws `SERVER_INVALID_PATH` (400) when it has one.
 */
export function requireNoTraversal(contentPath: string): void {
  if (hasTraversalSegment(contentPath)) throw new InvalidPath('Invalid path');
}

/**
 * The entries whose route path must be spelt plainly
 * ({@link requirePlainPath}): the file and folder operations
 * (next-file-operations.md), with `fileUpload`, which shares `fileCreate`'s
 * checks, and `uploadLink`, whose path is the one its link uploads to. Every other wildcard entry reads empty segments as one
 * ({@link collapseEmptySegments}).
 */
export const PLAIN_PATH_ENTRIES: ReadonlySet<ServerEntryName> = new Set([
  'fileCreate',
  'fileUpload',
  'uploadLink',
  'directoryCreate',
  'pathDelete',
  'pathCopy',
  'pathMove',
  'pathRename',
]);

/**
 * A browse path with each run of `/` read as one, so an empty segment
 * anywhere (`d//tmp/x`, `d/tmp//x`) names what the path names without it,
 * for the scope check and the handler alike (T30b, #351 finding 34).
 *
 * @param spelled - The path as given.
 * @returns It, with empty segments collapsed.
 */
export const collapseEmptySegments = (spelled: string): string =>
  spelled.replace(/\/{2,}/g, '/');

/**
 * Refuse a browse path that isn't spelt plainly: more than one leading
 * `/`, an empty or `.` segment,
 * or (Windows) a backslash, any of which would name another folder than the
 * spelling shows (`..` is refused already).
 *
 * @param spelled - The path as given.
 * @param platform - The platform (default: this process's).
 * @throws `SERVER_INVALID_PATH` (400).
 */
export function requirePlainPath(
  spelled: string,
  platform: NodeJS.Platform = process.platform,
): void {
  // One leading `/` is the browse path without it (#351 finding 22); a
  // second one leaves an empty segment, refused below.
  const inner = spelled.replace(/^\//, '').replace(/\/+$/, '');
  const odd =
    (platform === 'win32' && inner.includes('\\')) ||
    inner.split('/').some((segment) => segment === '' || segment === '.');
  if (odd) throw new InvalidPath('Invalid path');
}

/** A dot segment, plain or with `%2e` for either dot. */
const DOT_SEGMENT = /^(\.|%2e){1,2}$/i;

/**
 * Refuse a share target with a dot segment, plain or literally encoded: one
 * or two of `.` or `%2e` (any case), so `.`, `..`, `%2e`, `.%2e`, `%2e.` and
 * `%2e%2e`. The share URL carries the path to a browser, which would read any
 * of these as `.` or `..`.
 *
 * @param targetPath - The share target as the request body gives it.
 * @throws `SERVER_INVALID_PATH` (400) when it has one.
 */
export function requireNoShareTraversal(targetPath: string): void {
  requireNoTraversal(targetPath);
  if (targetPath.split(/[\\/]/).some((segment) => DOT_SEGMENT.test(segment)))
    throw new InvalidPath('Invalid path');
}
