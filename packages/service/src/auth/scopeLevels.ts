/**
 * Scopes at a level (Decision 257): of the entries as resolved from the config, those that count for a call that needs `read`, `write` or `destructive`. An `allow` allows up to its level and a `deny` refuses from its level up; one without a level counts at each. The rest is today's rules (`keys.ts`). A list left with nothing allows nothing: it never turns into "no scopes", which is no limit. Pure.
 *
 * @packageDocumentation
 */

import {
  type Permission,
  permissionIncludes,
} from '@karmaniverous/jeeves-server-core';

import type { ScopeEntry } from '../config/schema.js';
import type { NormalizedScopes, ResolvedScopes } from '../config/types.js';
import type { ScopeList } from './scopeAccess.js';

/** The patterns of the entries that count. */
const patternsOf = (
  entries: readonly ScopeEntry[],
  counts: (level: Permission) => boolean,
): string[] =>
  entries.flatMap((entry) =>
    typeof entry === 'string' ? entry : counts(entry.level) ? entry.path : [],
  );

/**
 * The scopes that hold for one level.
 *
 * @param scopes - The scopes, with their levels.
 * @param level - The level a call needs.
 * @returns The path patterns that decide.
 */
export function atLevel(
  scopes: ResolvedScopes,
  level: Permission,
): NormalizedScopes {
  const upTo = (held: Permission) => permissionIncludes(held, level);
  const fromOn = (held: Permission) => permissionIncludes(level, held);
  return {
    allow: patternsOf(scopes.allow, upTo),
    deny: patternsOf(scopes.deny, fromOn),
    explicitAllow: patternsOf(scopes.explicitAllow, upTo),
    explicitDeny: patternsOf(scopes.explicitDeny, fromOn),
  };
}

/**
 * The {@link ScopeList} of a caller's scopes at a level.
 *
 * @param scopes - The scopes (`null` or absent: unrestricted).
 * @param level - The level a call needs.
 * @returns An empty list when unrestricted, else a one-element list.
 */
export const scopesAt = (
  scopes: ResolvedScopes | null | undefined,
  level: Permission,
): ScopeList => (scopes ? [atLevel(scopes, level)] : []);

/**
 * Whether any entry has a level: only then do replies say what someone may
 * do, so that nobody else's change.
 *
 * @param scopes - The scopes.
 * @returns Whether one has.
 */
export const hasLevels = (scopes: ResolvedScopes | null): boolean =>
  scopes !== null &&
  Object.values(scopes)
    .flat()
    .some((entry) => typeof entry !== 'string');
