/**
 * Scope checks on the file a request names, not only the string it spells. A file has one address under every root whose folder holds it (roots may lie inside each other), and it is the same file at each. So one address in scope is enough, whichever the request uses, and a deny on any address holds for all of them. Other spellings may only add denials (reviews of PR #330): a doubled separator, an NTFS stream suffix, an 8.3 short name, and the real path behind a symbolic link, under every root's configured and real folder. A link therefore never opens what no address of the link itself allows. The one thing given up: an explicit allow of one address doesn't override a deny written for the same file under another. The `Resolved` checks read the file system, and only when scopes apply; {@link scopedEntryFilter} looks up only the folder it is for, and suits loops over its entries.
 *
 * @packageDocumentation
 */

import path from 'node:path';

import type { NormalizedScopes } from '../config/types.js';
import { type RootEntry, urlPathToFs } from '../util/platform.js';
import {
  browsePathsOf,
  otherPathsOf,
  realPathOfNearest,
} from './browsePaths.js';
import {
  canAccessPath,
  canNavigatePath,
  deniesAccess,
  deniesNavigation,
  type ScopeList,
} from './scopeAccess.js';

/** A scope check of what a browse path names; `rootsOf` is called only when scopes apply. */
type FileCheck = (
  urlPath: string,
  scopes: ScopeList,
  rootsOf: () => RootEntry[],
) => boolean;

/**
 * A scope check of one browse path, for several scope lists: what the path
 * names is worked out, and looked up on disk, once at most.
 */
type PathCheck = (
  urlPath: string,
  rootsOf: () => RootEntry[],
) => (scopes: ScopeList) => boolean;

/** A function that works its value out at the first call. */
const once = <T>(make: () => T): (() => T) => {
  let made: { value: T } | undefined;
  return () => (made ??= { value: make() }).value;
};

/**
 * A scope check on every address of what a browse path names: each scope
 * object must allow one of them, and none may deny any spelling.
 *
 * @param allows - The scope check of one path.
 * @param denies - The deny check of one scope object.
 * @param followLinks - Whether the real path may add denials.
 * @returns The check.
 */
const pathCheck =
  (
    allows: (urlPath: string, scopes: ScopeList) => boolean,
    denies: (urlPath: string, scopes: NormalizedScopes) => boolean,
    followLinks: boolean,
  ): PathCheck =>
  (urlPath, rootsOf) => {
    const other = once(() => otherPathsOf(urlPath, rootsOf(), followLinks));
    const spellings = once(() => other()?.spellings() ?? []);
    return (scopes) => {
      if (scopes.length === 0) return true;
      const named = other();
      if (named === null) return false;
      const addresses = [...new Set([urlPath, ...named.addresses])];
      // The allow first: nothing is looked up on disk for a path out of scope.
      return (
        scopes.every((s) => addresses.some((p) => allows(p, [s]))) &&
        !spellings().some((p) => scopes.some((s) => denies(p, s)))
      );
    };
  };

/** A {@link PathCheck} for one scope list. */
const fileCheck =
  (check: PathCheck): FileCheck =>
  (urlPath, scopes, rootsOf) =>
    check(urlPath, rootsOf)(scopes);

/** {@link canAccessResolved}, for several scope lists. */
export const contentCheckOf = pathCheck(canAccessPath, deniesAccess, true);

/** {@link canNavigateResolved}, for several scope lists. */
export const folderCheckOf = pathCheck(canNavigatePath, deniesNavigation, true);

/** True when the scopes grant access to the content `urlPath` names. */
export const canAccessResolved = fileCheck(contentCheckOf);

/** True when the scopes allow navigating the directory `urlPath` names. */
export const canNavigateResolved = fileCheck(folderCheckOf);

/** {@link canAccessResolved} without the real path: no file system access. */
const canAccessAddress = fileCheck(
  pathCheck(canAccessPath, deniesAccess, false),
);

/** {@link canNavigateResolved} without the real path: no file system access. */
const canNavigateAddress = fileCheck(
  pathCheck(canNavigatePath, deniesNavigation, false),
);

/**
 * Predicate over entries below a directory: given an entry's `/`- or
 * `\`-separated path relative to that directory, decides inclusion.
 */
type EntryFilter = (relativePath: string, isDirectory: boolean) => boolean;

/**
 * Build the {@link EntryFilter} for the entries below the directory at
 * `dirUrlPath` under `scopes`: files must be in scope, directories
 * navigable. Archive export, its size limit and `itemCount` all use it, so
 * they agree. The directory's real path is looked up, once; an entry that is
 * itself a link is the caller's to look at.
 *
 * @param dirUrlPath - The directory's browse path.
 * @param scopes - The scope list.
 * @param roots - The roots.
 * @returns The filter.
 */
export function scopedEntryFilter(
  dirUrlPath: string,
  scopes: ScopeList,
  roots: RootEntry[],
): EntryFilter {
  if (scopes.length === 0) return () => true;
  const base = dirUrlPath.replace(/\/+$/, '');
  const fsPath = urlPathToFs(base, roots);
  const folder = fsPath === null ? null : path.resolve(fsPath);
  const real = folder === null ? null : realPathOfNearest(folder);
  const realBases =
    real === null || real === folder
      ? []
      : browsePathsOf(real, roots, process.platform).map((at) =>
          at.replace(/\/+$/, ''),
        );
  return (relativePath, isDirectory) => {
    const name = relativePath.replace(/\\/g, '/');
    const allowed = isDirectory ? canNavigateAddress : canAccessAddress;
    const denies = isDirectory ? deniesNavigation : deniesAccess;
    return (
      allowed(`${base}/${name}`, scopes, () => roots) &&
      !realBases.some((at) => scopes.some((s) => denies(`${at}/${name}`, s)))
    );
  };
}
