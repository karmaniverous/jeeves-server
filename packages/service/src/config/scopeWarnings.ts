/**
 * What the service says about scopes that are valid but don't do what they seem to (server spec 3.24, Design 1; Decisions 270 and 278): a `deny` that names `/runner` or `/event` where it has no effect, for the start-up log and `config validate`, and `read` alone on the config file, for `config validate`. Reads the file system for the config file's real path.
 *
 * @packageDocumentation
 */

import path from 'node:path';

import {
  type AccessCaller,
  levelOn,
  pageAccess,
  RUNNER_PATH,
} from '../auth/accessLevel.js';
import { EVENT_KEY_PATH } from '../auth/eventKeys.js';
import { getRoots, rootUrlOf } from '../util/platform.js';
import { resolveInsiders } from './resolve.js';
import { isScopeName, type JeevesConfig, type ScopeEntry } from './schema.js';
import type { RuntimeConfig } from './types.js';

/** The pages every insider has an allow on, as if in their own entry. */
const OPEN_PAGES = [RUNNER_PATH, EVENT_KEY_PATH] as const;

/** The page a pattern names (`/runner`, `/runner/**`), and not a wide one. */
const pageNamedBy = (pattern: string) =>
  OPEN_PAGES.find(
    (page) => page === pattern.toLowerCase().replace(/\/(\*\*?)?$/, ''),
  );

/** An insider's denies that aren't in their own entry's `deny`, and where. */
function indirectDenies(
  scopes: JeevesConfig['insiders'][string]['scopes'],
  named: JeevesConfig['scopes'],
): { where: string; deny: ScopeEntry[] }[] {
  if (scopes === undefined) return [];
  if (typeof scopes === 'object' && !Array.isArray(scopes))
    return [{ where: 'inside "scopes"', deny: scopes.deny ?? [] }];
  return [scopes].flat().flatMap((name) =>
    typeof name === 'string' && isScopeName(name)
      ? {
          where: `in the named scope "${name}"`,
          deny: named[name].deny ?? [],
        }
      : [],
  );
}

/**
 * One warning for each `deny` that names `/runner` or `/event` and has no
 * effect, because it is in a named scope or inside `scopes`.
 *
 * @param config - The validated config.
 * @returns The warnings: the person, the scope, the rule and where it has to
 *   stand.
 */
export const pageDenyWarnings = (
  config: Pick<JeevesConfig, 'insiders' | 'scopes'>,
): string[] =>
  Object.entries(config.insiders).flatMap(([email, entry]) => {
    const [insider] = resolveInsiders({ [email]: entry }, config.scopes);
    return indirectDenies(entry.scopes, config.scopes).flatMap(
      ({ where, deny }) =>
        deny.flatMap((rule) => {
          const { path: pattern, level } =
            typeof rule === 'string'
              ? { path: rule, level: 'read' as const }
              : rule;
          const page = pageNamedBy(pattern);
          const caller: AccessCaller = {
            kind: 'session',
            name: email,
            scopes: insider.scopes,
          };
          // Their own deny may close the page all the same.
          if (page === undefined || !pageAccess(caller, page)(level)) return [];
          return `The deny ${JSON.stringify(rule)} ${where} has no effect for insider ${email}: every insider may use ${page} unless their own entry denies it. Put it in "deny" directly in insiders["${email}"], beside "scopes".`;
        }),
    );
  });

/**
 * One warning for each insider or key that may read the config file but not
 * change it.
 *
 * @param config - The resolved config.
 * @returns The warnings; none when the file is under no root.
 */
export function configFileReadWarnings(
  config: Pick<
    RuntimeConfig,
    'configPath' | 'roots' | 'resolvedInsiders' | 'resolvedKeys'
  >,
): string[] {
  const file = path.resolve(config.configPath);
  const roots = getRoots(config.roots);
  const urlPath = rootUrlOf(file, roots);
  if (urlPath === null) return [];
  const callers: (AccessCaller & { who: string })[] = [
    ...config.resolvedInsiders.map(({ email, scopes }) => ({
      kind: 'session' as const,
      name: email,
      scopes,
      who: `insider ${email}`,
    })),
    ...config.resolvedKeys.map(({ name, scopes }) => ({
      kind: 'machineKey' as const,
      name,
      scopes,
      who: `key "${name}"`,
    })),
  ];
  return callers
    .filter((caller) => levelOn(caller, urlPath, () => roots) === 'read')
    .map(
      ({ who }) =>
        `The scopes of ${who} give read, and no more, on the config file ${file}. It holds the secrets that all keys come from, so whoever can read it can act as anyone: deny it to them.`,
    );
}
