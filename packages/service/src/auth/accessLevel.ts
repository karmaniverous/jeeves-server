/**
 * Which level (`read`, `write`, `destructive`) a caller has on a path: the one answer that the access hook, the handlers and `authStatus`'s `check` all use (server spec 3.24, Designs 1 and 2). For a file or folder it is the scope check on everything the path names (`resolvedScope.ts`). Three paths stand for a page of the server instead: `/event` (Decision 238) and `/runner`, on which every insider has an allow as if it stood in their own entry, so that only a `deny` in their own entry limits them, and `/jeeves-tools` (spec 3.22 Design 3). A connected app never has more than the level it was given. Reads the file system for a path in scope: real paths.
 *
 * @packageDocumentation
 */

import {
  type Permission,
  permissionIncludes,
  PERMISSIONS,
} from '@karmaniverous/jeeves-server-core';

import { LevelMissing, OutOfScope } from '../api/errors.js';
import { INTERNAL_KEY_NAME, type ResolvedScopes } from '../config/types.js';
import type { RootEntry } from '../util/platform.js';
import type { Identity } from './credentials.js';
import { EVENT_KEY_PATH } from './eventKeys.js';
import { contentCheckOf, folderCheckOf } from './resolvedScope.js';
import { canAccessPath, type ScopeList } from './scopeAccess.js';
import { scopesAt } from './scopeLevels.js';

/** The path whose scope decides who may have jeeves-tools. */
export const TOOLS_PATH = '/jeeves-tools';

/** The path whose scope decides who may use the Runner page, and how. */
export const RUNNER_PATH = '/runner';

/** A path that stands for a page, with a rule of its own. */
type PagePath = typeof EVENT_KEY_PATH | typeof RUNNER_PATH | typeof TOOLS_PATH;

const PAGE_PATHS: readonly PagePath[] = [
  EVENT_KEY_PATH,
  RUNNER_PATH,
  TOOLS_PATH,
];

/** Whose access it is. */
export type AccessCaller = Pick<
  Identity,
  'kind' | 'name' | 'scopes' | 'permission'
>;

/** Whether a caller may do what needs a level, in one place. */
export type Allows = (level: Permission) => boolean;

/** A caller's scopes as a check, held to the level of a connected app. */
const allowsOf =
  (
    { scopes, permission }: Pick<AccessCaller, 'scopes' | 'permission'>,
    check: (scopes: ScopeList) => boolean,
  ): Allows =>
  (level) =>
    (permission === undefined || permissionIncludes(permission, level)) &&
    check(scopesAt(scopes, level));

/**
 * What a caller may do with a file or folder: the content itself, not only
 * passing through it.
 *
 * @param caller - Who asks.
 * @param urlPath - The browse path (leading `/`).
 * @param rootsOf - The roots, read only when scopes apply.
 * @returns Whether each level is allowed; the path is looked up once.
 */
export const contentAccess = (
  caller: AccessCaller,
  urlPath: string,
  rootsOf: () => RootEntry[],
): Allows => allowsOf(caller, contentCheckOf(urlPath, rootsOf));

/** {@link contentAccess}, also for a folder on the way to an allowed path. */
export const folderAccess = (
  caller: AccessCaller,
  urlPath: string,
  rootsOf: () => RootEntry[],
): Allows => allowsOf(caller, folderCheckOf(urlPath, rootsOf));

/** Scopes with an allow on a path, as if it stood in the entry itself. */
const withOwnAllow = (
  scopes: ResolvedScopes | null,
  path: string,
): ResolvedScopes | null =>
  scopes && { ...scopes, explicitAllow: [...scopes.explicitAllow, path] };

/**
 * What a caller may do on a page.
 *
 * @param caller - Who asks.
 * @param page - The page's path.
 * @returns Whether each level is allowed.
 */
export function pageAccess(caller: AccessCaller, page: PagePath): Allows {
  const check = (scopes: ScopeList) => canAccessPath(page, scopes);
  if (caller.kind !== 'machineKey')
    return allowsOf(
      page === TOOLS_PATH
        ? caller
        : { ...caller, scopes: withOwnAllow(caller.scopes, page) },
      check,
    );
  // The runner takes a machine key without scopes only (Decision 29), and
  // the server's own key is no caller of jeeves-tools.
  if (page === RUNNER_PATH) return () => caller.scopes === null;
  if (page === TOOLS_PATH && caller.name === INTERNAL_KEY_NAME)
    return () => false;
  return allowsOf(caller, check);
}

/**
 * The highest level allowed.
 *
 * @param allows - Whether each level is.
 * @returns The level, or null when not even `read` is.
 */
export function levelOf(allows: Allows): Permission | null {
  let held: Permission | null = null;
  // Upwards: a path out of scope is refused before anything is looked up.
  for (const level of PERMISSIONS) {
    if (!allows(level)) break;
    held = level;
  }
  return held;
}

/**
 * The highest level a caller has on any path a scope can name.
 *
 * @param caller - Who asks.
 * @param urlPath - A browse path or a page's (leading `/`).
 * @param rootsOf - The roots.
 * @returns The level, or null for none, whether or not anything is there.
 */
export function levelOn(
  caller: AccessCaller,
  urlPath: string,
  rootsOf: () => RootEntry[],
): Permission | null {
  // As patterns are matched: in any case, trailing slashes left out.
  const spelt = urlPath.toLowerCase().replace(/\/+$/, '');
  const page = PAGE_PATHS.find((path) => path === spelt);
  return levelOf(
    page === undefined
      ? contentAccess(caller, urlPath, rootsOf)
      : pageAccess(caller, page),
  );
}

/**
 * The refusal (`SERVER_OUT_OF_SCOPE`, 403) of a call whose level isn't
 * allowed. The message names the level that is missing when a lower one is
 * allowed.
 *
 * @param allows - Whether each level is allowed; the needed one isn't.
 * @param needed - The level the call needs.
 * @param where - The place to name, in parentheses, if any.
 * @returns The error to throw.
 */
export function levelRefusal(
  allows: Allows,
  needed: Permission,
  where?: string,
): Error {
  const held = levelOf(allows);
  const named = where === undefined ? [] : [where];
  return held === null
    ? new OutOfScope(...named)
    : new LevelMissing(needed, held, ...named);
}
