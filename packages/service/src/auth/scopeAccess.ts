/**
 * Path-level scope decisions: strict content access, directory navigation
 * (ancestors of allowed paths). Pure functions over a {@link ScopeList}, the
 * scope objects that must all pass; no I/O. They read one spelling: what a
 * path names on disk is checked by `resolvedScope.ts`.
 *
 * @packageDocumentation
 */

import picomatch from 'picomatch';

import type { NormalizedScopes } from '../config/types.js';
import {
  _pathMatchesPatterns as pathMatchesPatterns,
  _pathMatchesScopes as pathMatchesScopes,
} from './keys.js';

/**
 * The scopes an identity carries: scope objects that must **all** pass.
 * Empty: unrestricted. One object: the insider's or key's own scopes, the
 * most any identity carries today ({@link scopeListOf}). Two would never be
 * merged into one, because an object's `explicitAllow` overrides its own
 * `deny`.
 */
export type ScopeList = readonly NormalizedScopes[];

/**
 * The {@link ScopeList} of one configured scope value.
 *
 * @param scopes - The scopes (`null` or absent: unrestricted).
 * @returns An empty list when unrestricted, else a one-element list.
 */
export const scopeListOf = (
  scopes: NormalizedScopes | null | undefined,
): ScopeList => (scopes ? [scopes] : []);

/**
 * True when every scope object grants access to the content at `urlPath`
 * (an empty list is unrestricted).
 *
 * @param urlPath - The content path.
 * @param scopes - The scope list.
 * @returns Whether it may be read or written.
 */
export function canAccessPath(urlPath: string, scopes: ScopeList): boolean {
  return scopes.every((s) => pathMatchesScopes(urlPath, s));
}

/**
 * True when `dirPath` is the root, a path matched by `pattern`'s leading
 * segments, or anything below a `**` segment: i.e. a directory from which
 * a path matching `pattern` may be reached. Matching is per segment and
 * case-insensitive, so wildcard segments (e.g. `jeeves-*`) are honoured.
 */
export function isAncestorOfPattern(dirPath: string, pattern: string): boolean {
  const dirSegments = dirPath.toLowerCase().split('/').filter(Boolean);
  const patternSegments = pattern.toLowerCase().split('/').filter(Boolean);
  for (let i = 0; i < dirSegments.length; i++) {
    const patternSegment = patternSegments[i] as string | undefined;
    if (patternSegment === undefined) return false;
    if (patternSegment === '**') return true;
    if (!picomatch.isMatch(dirSegments[i], patternSegment, { dot: true }))
      return false;
  }
  return true;
}

/**
 * True when one scope object allows navigating the directory at `dirPath`
 * (see {@link canNavigatePath}).
 */
function canNavigateOne(dirPath: string, scopes: NormalizedScopes): boolean {
  if (pathMatchesScopes(dirPath, scopes)) return true;
  if (
    scopes.explicitDeny.length > 0 &&
    pathMatchesPatterns(dirPath, scopes.explicitDeny)
  )
    return false;
  if (scopes.explicitAllow.some((p) => isAncestorOfPattern(dirPath, p)))
    return true;
  if (scopes.deny.length > 0 && pathMatchesPatterns(dirPath, scopes.deny))
    return false;
  return scopes.allow.some((p) => isAncestorOfPattern(dirPath, p));
}

/**
 * True when every scope object allows navigating (listing) the directory at
 * `dirPath`: either the directory itself is in scope, or it is an ancestor
 * of an allowed path and is not denied. Listings must still filter their
 * entries. An empty list is unrestricted.
 *
 * @param dirPath - The directory's path.
 * @param scopes - The scope list.
 * @returns Whether it may be listed.
 */
export function canNavigatePath(dirPath: string, scopes: ScopeList): boolean {
  return scopes.every((s) => canNavigateOne(dirPath, s));
}

/**
 * True when one scope object's deny rules refuse the content at `urlPath`,
 * whatever its allow rules say: an explicit deny, or a named deny no
 * explicit allow overrides (the deny half of `pathMatchesScopes`).
 *
 * @param urlPath - The content path.
 * @param scopes - The scope object.
 * @returns Whether it denies the path.
 */
export function deniesAccess(
  urlPath: string,
  scopes: NormalizedScopes,
): boolean {
  if (pathMatchesPatterns(urlPath, scopes.explicitDeny)) return true;
  if (pathMatchesPatterns(urlPath, scopes.explicitAllow)) return false;
  return pathMatchesPatterns(urlPath, scopes.deny);
}

/**
 * True when one scope object's deny rules refuse navigating the directory
 * at `dirPath`, whatever its allow rules say: an explicit deny, or a named
 * deny that neither an explicit allow of the directory nor one below it
 * overrides (the deny half of {@link canNavigateOne}).
 *
 * @param dirPath - The directory's path.
 * @param scopes - The scope object.
 * @returns Whether it denies navigating it.
 */
export function deniesNavigation(
  dirPath: string,
  scopes: NormalizedScopes,
): boolean {
  if (pathMatchesPatterns(dirPath, scopes.explicitDeny)) return true;
  return (
    deniesAccess(dirPath, scopes) &&
    !scopes.explicitAllow.some((p) => isAncestorOfPattern(dirPath, p))
  );
}
