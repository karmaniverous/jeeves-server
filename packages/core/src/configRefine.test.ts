/**
 * The config's cross-field checks (`refineJeevesConfig`, moved out of
 * `schema.ts` in T7): each rule refuses its broken config at its path, and a
 * config that keeps every rule passes.
 */

import { describe, expect, it } from 'vitest';

import { jeevesConfigSchema } from './schema.js';

const base = {
  chromePath: 'chrome',
  auth: { modes: ['keys'] },
  keys: { primary: 'seed' },
  scopes: { pub: { allow: ['/j/public/**'] } },
};

/** The issues of `base` with `extra` merged in, as path and message. */
const issues = (extra: Record<string, unknown>) =>
  (jeevesConfigSchema.safeParse({ ...base, ...extra }).error?.issues ?? []).map(
    (i) => [i.path.join('.'), i.message],
  );

const google = { clientId: 'id', clientSecret: 'secret' };
const email = { smtpUrl: 'smtps://x', fromAddress: 'jeeves@example.com' };

describe('refineJeevesConfig', () => {
  it('passes a config that keeps every rule, named scopes included', () => {
    expect(
      issues({
        auth: {
          modes: ['google', 'email', 'keys'],
          google,
          email,
          sessionSecret: 'secret',
        },
        publicUrl: 'https://docs.example.com',
        insiders: { 'ann@example.com': { scopes: 'pub' } },
        keys: { primary: 'seed', scoped: { key: 'k', scopes: ['pub'] } },
        outsiderPolicy: 'pub',
        mcp: { scopes: 'pub' },
      }),
    ).toEqual([]);
  });

  it.each([
    [
      'google without its settings',
      { auth: { modes: ['google'] }, trustProxyHeaders: true },
      [
        [
          'auth.google',
          'auth.google is required when auth.modes includes "google"',
        ],
        [
          'auth.sessionSecret',
          'auth.sessionSecret is required when auth.modes includes "google"',
        ],
      ],
    ],
    [
      'email without its settings',
      { auth: { modes: ['email'] }, trustProxyHeaders: true },
      [
        [
          'auth.email',
          'auth.email is required when auth.modes includes "email"',
        ],
        [
          'auth.sessionSecret',
          'auth.sessionSecret is required when auth.modes includes "email"',
        ],
      ],
    ],
    [
      'a login flow without a public origin',
      { auth: { modes: ['email'], email, sessionSecret: 's' } },
      [
        [
          'publicUrl',
          'publicUrl is required when email login is configured (or set trustProxyHeaders: true behind a proxy that sets X-Forwarded-* headers)',
        ],
      ],
    ],
    [
      'keys mode without keys',
      { keys: {} },
      [
        [
          'keys',
          'At least one key is required when auth.modes includes "keys"',
        ],
      ],
    ],
    [
      'a reserved key with scopes',
      { keys: { primary: 'seed', _plugin: { key: 'k', scopes: ['/j/**'] } } },
      [
        [
          'keys._plugin',
          '_plugin key must not have scopes (it is always unscoped)',
        ],
      ],
    ],
    [
      'undefined scope names everywhere they can be used',
      {
        insiders: { 'ann@example.com': { scopes: 'nope' } },
        keys: { primary: 'seed', scoped: { key: 'k', scopes: ['nope'] } },
        outsiderPolicy: 'nope',
        mcp: { scopes: 'nope' },
      },
      [
        [
          'insiders.ann@example.com.scopes',
          'Scope "nope" is not defined in the top-level scopes map',
        ],
        [
          'keys.scoped.scopes',
          'Scope "nope" is not defined in the top-level scopes map',
        ],
        [
          'outsiderPolicy',
          'Scope "nope" is not defined in the top-level scopes map',
        ],
        [
          'mcp.scopes',
          'Scope "nope" is not defined in the top-level scopes map',
        ],
      ],
    ],
  ])('refuses %s', (_name, extra, expected) => {
    expect(issues(extra)).toEqual(expected);
  });
});
