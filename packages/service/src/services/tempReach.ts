/**
 * Temporary siblings are unreachable (Decision 118): a path with a segment named like a temporary sibling (`.<name>.jeeves-tmp-<hex>`, `util/tempSibling.ts`) is answered as if nothing were there, for every caller and on every route, and such a name can't be given to a new entry. The file holds another file's new content during a write, and for up to an hour after a crash, under a name no scope rule written for that file matches. A path is checked as spelt and, where its real path differs, in the part that differs, so a link, a short name or another case reaches it no better. Parked entries (`keep-`) are the user's own and stay reachable. Reads the file system (real paths).
 *
 * @packageDocumentation
 */

import path from 'node:path';

import { capArg, InvalidRequest, NotFound } from '../api/errors.js';
import { realPathOfNearest } from '../auth/resolvedScope.js';
import { type RootEntry, urlPathToFs } from '../util/platform.js';
import { hasTempSiblingName } from '../util/tempSibling.js';

/** Message of `SERVER_NOT_FOUND` for a path with nothing there. */
export const NOT_FOUND_MESSAGE = 'Not found';

/**
 * The part of a real path that the spelling doesn't show: its segments from
 * the first one that differs from the spelt path's.
 *
 * @param spelt - The path as the request resolved it, lexically.
 * @param real - Its real path.
 * @returns The differing tail (`''` when they are the same path).
 */
function unspeltTail(spelt: string, real: string): string {
  const speltSegments = spelt.split(path.sep);
  const realSegments = real.split(path.sep);
  const same = realSegments.findIndex(
    (segment, i) => segment !== speltSegments[i],
  );
  return same === -1 ? '' : realSegments.slice(same).join('/');
}

/**
 * Whether a path leads to a temporary sibling or into one: a segment of
 * the browse path as spelt, or of what a link, a short name or another
 * case in it resolves to on disk, is a temporary sibling's name.
 *
 * @param urlPath - The browse path.
 * @param fsPath - The file system path it names.
 * @returns Whether it does.
 */
export function leadsToTempSibling(urlPath: string, fsPath: string): boolean {
  if (hasTempSiblingName(urlPath)) return true;
  const spelt = path.resolve(fsPath);
  return hasTempSiblingName(unspeltTail(spelt, realPathOfNearest(spelt)));
}

/**
 * {@link leadsToTempSibling} for a browse path under the roots.
 *
 * @param urlPath - The browse path (with or without its leading `/`).
 * @param roots - The roots.
 * @returns Whether it leads to a temporary sibling; a path under no root
 *   is judged as spelt.
 */
export function isTempSiblingPath(
  urlPath: string,
  roots: RootEntry[],
): boolean {
  const fsPath = urlPathToFs(urlPath, roots);
  return fsPath === null
    ? hasTempSiblingName(urlPath)
    : leadsToTempSibling(urlPath, fsPath);
}

/**
 * Refuse a path that leads to a temporary sibling, as if it were absent.
 *
 * @param urlPath - The browse path.
 * @param roots - The roots.
 * @throws `SERVER_NOT_FOUND` (404).
 */
export function requireReachable(urlPath: string, roots: RootEntry[]): void {
  if (isTempSiblingPath(urlPath, roots)) throw new NotFound(NOT_FOUND_MESSAGE);
}

/**
 * Refuse a temporary sibling's name for a new entry (a create, an upload,
 * or the destination of a copy, move or rename).
 *
 * @param name - The new entry's name.
 * @throws `SERVER_INVALID_REQUEST` (400).
 */
export function requireUnreservedName(name: string): void {
  if (hasTempSiblingName(name))
    throw new InvalidRequest(
      capArg(
        `Name ${JSON.stringify(name)} is reserved for the server's temporary files`,
      ),
    );
}
