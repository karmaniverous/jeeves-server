/**
 * The cross-field checks of the config (`jeevesConfigSchema`'s refinement): each sign-in mode's settings, a public origin for login flows, keys for keys mode, reserved keys without scopes, consumer slice keys (a string seed, never a `keys` name), the authorization server's requirements (Decision 135), and in every `scopes` value (insiders, keys, `outsiderPolicy`) each named scope defined and no list that mixes names and paths.
 *
 * @packageDocumentation
 */

import type { z } from 'zod';

import { refineAuthorizationServer } from './configAuthorizationServer.js';
import { getScopeRefs } from './configAuthSchema.js';
import { isKeySeed } from './configConsumers.js';
import { mixedScopes, mixedScopesMessage } from './configMixedScopes.js';
import type { JeevesConfigObject } from './schema.js';

/** Key names the server reserves: its rendering key and the plugin's. */
const RESERVED_KEY_NAMES: readonly string[] = ['_internal', '_plugin'];

/**
 * Add an issue to `ctx` for each cross-field rule `config` breaks.
 *
 * @param config - The parsed config.
 * @param ctx - The refinement context.
 */
export function refineJeevesConfig(
  config: JeevesConfigObject,
  ctx: z.RefinementCtx,
): void {
  // Google auth mode requires google config + sessionSecret
  if (config.auth.modes.includes('google')) {
    if (!config.auth.google) {
      ctx.addIssue({
        code: 'custom',
        message: 'auth.google is required when auth.modes includes "google"',
        path: ['auth', 'google'],
      });
    }
    if (!config.auth.sessionSecret) {
      ctx.addIssue({
        code: 'custom',
        message:
          'auth.sessionSecret is required when auth.modes includes "google"',
        path: ['auth', 'sessionSecret'],
      });
    }
  }

  // Email auth mode requires email config
  if (config.auth.modes.includes('email')) {
    if (!config.auth.email) {
      ctx.addIssue({
        code: 'custom',
        message: 'auth.email is required when auth.modes includes "email"',
        path: ['auth', 'email'],
      });
    }
    if (!config.auth.sessionSecret) {
      ctx.addIssue({
        code: 'custom',
        message:
          'auth.sessionSecret is required when auth.modes includes "email"',
        path: ['auth', 'sessionSecret'],
      });
    }
  }

  // Login links and OAuth redirects are absolute URLs on a trusted public
  // origin: publicUrl, or forwarding headers only when explicitly trusted.
  const loginFlows = [
    config.auth.modes.includes('email') ? 'email login' : null,
    config.auth.modes.includes('google') ? 'Google login' : null,
    config.oauth ? 'OAuth (oauth)' : null,
  ].filter((flow): flow is string => flow !== null);
  if (loginFlows.length > 0 && !config.publicUrl && !config.trustProxyHeaders) {
    ctx.addIssue({
      code: 'custom',
      message: `publicUrl is required when ${loginFlows.join(', ')} is configured (or set trustProxyHeaders: true behind a proxy that sets X-Forwarded-* headers)`,
      path: ['publicUrl'],
    });
  }

  // Keys auth mode requires at least one key
  if (
    config.auth.modes.includes('keys') &&
    Object.keys(config.keys).length === 0
  ) {
    ctx.addIssue({
      code: 'custom',
      message: 'At least one key is required when auth.modes includes "keys"',
      path: ['keys'],
    });
  }

  // _internal and _plugin keys must not have scopes
  for (const reserved of RESERVED_KEY_NAMES) {
    const key = config.keys[reserved];
    if (key && typeof key === 'object' && 'scopes' in key && key.scopes) {
      ctx.addIssue({
        code: 'custom',
        message: `${reserved} key must not have scopes (it is always unscoped)`,
        path: ['keys', reserved],
      });
    }
  }

  refineConsumerKeys(config, ctx);
  refineAuthorizationServer(config, ctx);

  refineScopes(config, ctx);
}

/**
 * Every `scopes` value (insiders, keys, `outsiderPolicy`) names only scopes
 * that are defined, and no list mixes names and paths.
 *
 * @param config - The parsed config.
 * @param ctx - The refinement context.
 */
function refineScopes(config: JeevesConfigObject, ctx: z.RefinementCtx): void {
  const check = (scopes: unknown, path: string[], ownAllow: boolean) => {
    for (const ref of getScopeRefs(scopes))
      if (!Object.hasOwn(config.scopes, ref))
        ctx.addIssue({
          code: 'custom',
          message: `Scope "${ref}" is not defined in the top-level scopes map`,
          path,
        });
    const mixed = mixedScopes(scopes);
    if (mixed)
      ctx.addIssue({
        code: 'custom',
        message: mixedScopesMessage(
          path.join(' > '),
          mixed,
          config.scopes,
          ownAllow,
        ),
        path,
      });
  };
  for (const [email, entry] of Object.entries(config.insiders))
    check(entry.scopes, ['insiders', email, 'scopes'], true);
  for (const [name, entry] of Object.entries(config.keys))
    if (typeof entry === 'object')
      check(entry.scopes, ['keys', name, 'scopes'], true);
  check(config.outsiderPolicy, ['outsiderPolicy'], false);
}

/**
 * A consumer slice's `key` is a key seed (Decision 85): when present it is a
 * string with something besides spaces, and its consumer id is neither a
 * name under `keys` (one name never stands for two machine keys) nor a
 * reserved key name (`_internal`, the server's rendering key, or
 * `_plugin`).
 *
 * @param config - The parsed config.
 * @param ctx - The refinement context.
 */
function refineConsumerKeys(
  config: JeevesConfigObject,
  ctx: z.RefinementCtx,
): void {
  for (const [id, slice] of Object.entries(config.consumers ?? {})) {
    if (!('key' in slice)) continue;
    if (!isKeySeed(slice.key))
      ctx.addIssue({
        code: 'custom',
        message: `consumers.${id}.key must be a string that isn't blank (a key seed)`,
        path: ['consumers', id, 'key'],
      });
    if (RESERVED_KEY_NAMES.includes(id))
      ctx.addIssue({
        code: 'custom',
        message: `consumers.${id} has a key, but ${id} is a reserved key name`,
        path: ['consumers', id],
      });
    if (Object.hasOwn(config.keys, id))
      ctx.addIssue({
        code: 'custom',
        message: `consumers.${id} has a key, and keys.${id} is also defined: a consumer id can't also be a key name`,
        path: ['consumers', id],
      });
  }
}
