/**
 * The check of a `scopes` list that mixes named scopes and paths (#453): such a list is an error, because the paths would have to be dropped, and a list whose named scopes only deny would then open everything. The message names the entry, the names and the paths, and writes the list out as the one object that says what it was meant to. Pure.
 *
 * @packageDocumentation
 */

import {
  isScopeName,
  type ScopeEntry,
  type ScopesObject,
} from './configAuthSchema.js';

/** The names and the paths of a list that holds both. */
export interface MixedScopes {
  /** The entries that are names of scopes. */
  names: string[];
  /** Everything else, a misspelt name included. */
  paths: ScopeEntry[];
}

/**
 * The names and the paths of a `scopes` value that is a list of both.
 *
 * @param scopes - The value.
 * @returns Both, or undefined for any other value.
 */
export function mixedScopes(scopes: unknown): MixedScopes | undefined {
  if (!Array.isArray(scopes)) return undefined;
  const entries = scopes as ScopeEntry[];
  const isName = (entry: ScopeEntry): entry is string =>
    typeof entry === 'string' && isScopeName(entry);
  const names = entries.filter(isName);
  const paths = entries.filter((entry) => !isName(entry));
  return names.length > 0 && paths.length > 0 ? { names, paths } : undefined;
}

/**
 * What is wrong with a mixed list, and how to write it.
 *
 * @param where - The setting, as written in the config.
 * @param mixed - Its names and paths.
 * @param named - The named scopes.
 * @param ownAllow - Whether the entry can also have an `allow` of its own.
 * @returns The message.
 */
export function mixedScopesMessage(
  where: string,
  { names, paths }: MixedScopes,
  named: Readonly<Record<string, ScopesObject | undefined>>,
  ownAllow: boolean,
): string {
  const quoted = (values: readonly ScopeEntry[]) =>
    values.map((value) => JSON.stringify(value)).join(', ');
  const all = (key: 'allow' | 'deny') =>
    names.flatMap((name) => named[name]?.[key] ?? []);
  const deny = all('deny');
  const instead = {
    allow: [...all('allow'), ...paths],
    ...(deny.length > 0 ? { deny } : {}),
  };
  return (
    `${where} mixes named scopes (${quoted(names)}) and paths (${quoted(paths)}) in one list, which can't be. ` +
    `Write it as one object instead: ${JSON.stringify(instead)}.` +
    (ownAllow
      ? ' Or keep only the names here, with the paths in the "allow" beside "scopes", but note that they then win over what the named scopes deny.'
      : '')
  );
}
