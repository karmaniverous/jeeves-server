/**
 * Which roots a person is shown, and under which of them a file is shown to that person. Roots may lie inside each other, so a file can have several addresses, and each opens it (`resolvedScope.ts`). A root is listed when the scopes name it, unless the person can open all of a listed root that holds it: there they find it as a folder. A file's address is the one under a root the person is shown, so its breadcrumbs open too. Reads the file system: the real paths of roots that lie inside each other, once, and what the scope checks read.
 *
 * @packageDocumentation
 */

import { type RootEntry, rootUrlOf } from '../util/platform.js';
import { folderInRoot } from './browsePaths.js';
import { canNavigateResolved } from './resolvedScope.js';
import {
  canAccessPath,
  canNavigatePath,
  type ScopeList,
} from './scopeAccess.js';

/**
 * Whether a root is found as a folder of another that the scopes open whole,
 * with every folder on the way.
 *
 * @param root - The root.
 * @param outer - The other root.
 * @param scopes - The scope list.
 * @param roots - The configured roots.
 * @returns Whether it is.
 */
function foundIn(
  root: RootEntry,
  outer: RootEntry,
  scopes: ScopeList,
  roots: RootEntry[],
): boolean {
  const address = folderInRoot(root, outer);
  if (address === null) return false;
  const top = `/${outer.id}`;
  const below = address.slice(top.length + 1).split('/');
  return (
    canAccessPath(top, scopes) &&
    canAccessPath(address, scopes) &&
    below.every((_, i) =>
      canNavigateResolved(
        [top, ...below.slice(0, i + 1)].join('/'),
        scopes,
        () => roots,
      ),
    )
  );
}

/**
 * The roots a person is shown.
 *
 * @param roots - The configured roots.
 * @param scopes - The person's scope list (empty: unrestricted).
 * @returns The roots, in the config's order.
 */
export function listedRoots(
  roots: RootEntry[],
  scopes: ScopeList,
): RootEntry[] {
  const named = roots.filter(
    ({ id }) =>
      canNavigatePath(`/${id}`, scopes) &&
      canNavigateResolved(`/${id}`, scopes, () => roots),
  );
  return named.filter(
    (root) => !named.some((outer) => foundIn(root, outer, scopes, roots)),
  );
}

/**
 * The roots with the one a browse path is under first, so that what is
 * worked out from them stays under the root the path uses.
 *
 * @param roots - The roots.
 * @param urlPath - The browse path (leading slash optional).
 * @returns The roots, reordered.
 */
export function rootFirst(roots: RootEntry[], urlPath: string): RootEntry[] {
  const at = `${urlPath.replace(/^\/+/, '')}/`;
  const own = roots.find(({ id }) => at.startsWith(`${id}/`));
  return own ? [own, ...roots.filter((root) => root !== own)] : roots;
}

/**
 * Finds the address to show a person for a file system path.
 *
 * @param fsPath - The path.
 * @param requested - The browse path they used for it, kept if it will do.
 * @returns The browse path (leading slash), or null under no root.
 */
type AddressOf = (fsPath: string, requested?: string) => string | null;

/**
 * The {@link AddressOf} of a person: under a root they are shown and by a
 * path they may navigate; for a file out of their reach, under the first
 * root that holds it.
 *
 * @param roots - The configured roots.
 * @param scopes - The person's scope list (empty: unrestricted).
 * @returns The function; the roots are looked at once, now.
 */
export function addressesFor(roots: RootEntry[], scopes: ScopeList): AddressOf {
  const listed = listedRoots(roots, scopes);
  return (fsPath, requested) => {
    const order =
      requested === undefined ? listed : rootFirst(listed, requested);
    for (const root of order) {
      const address = rootUrlOf(fsPath, [root]);
      if (address !== null && canNavigatePath(address, scopes)) return address;
    }
    return rootUrlOf(fsPath, roots);
  };
}
