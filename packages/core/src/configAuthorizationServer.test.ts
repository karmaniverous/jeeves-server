/**
 * The `authorizationServer` block (spec 3.19 §7) and Decision 135's
 * cross-field rule, through `jeevesConfigSchema`; and `mcp.allowedOrigins`
 * (Decision 149).
 */

import { describe, expect, it } from 'vitest';

import { jeevesConfigSchema } from './schema.js';

const base = {
  chromePath: 'chrome',
  auth: { modes: ['keys'], sessionSecret: 'secret' },
  keys: { primary: 'seed' },
  publicUrl: 'https://docs.example.com',
};

const enabled = { enabled: true, grantDir: '/var/jeeves/grants' };

/** The parse of `base` with `extra` merged in. */
const parse = (extra: Record<string, unknown>) =>
  jeevesConfigSchema.safeParse({ ...base, ...extra });

/** The issues of `base` with `extra` merged in, as path and message. */
const issues = (extra: Record<string, unknown>) =>
  (parse(extra).error?.issues ?? []).map((i) => [i.path.join('.'), i.message]);

describe('authorizationServer', () => {
  it('is absent by default, and mcp.allowedOrigins is any origin', () => {
    const config = parse({}).data;
    expect(config?.authorizationServer).toBeUndefined();
    expect(config?.mcp.allowedOrigins).toBe('*');
  });

  it('fills its defaults', () => {
    expect(
      parse({ authorizationServer: {} }).data?.authorizationServer,
    ).toEqual({
      enabled: false,
      accessTokenTtlSeconds: 3600,
      grantIdleDays: 30,
      clients: { known: true, allow: [], static: [] },
    });
  });

  it('passes when enabled with everything it needs', () => {
    expect(
      issues({
        authorizationServer: {
          ...enabled,
          clients: {
            allow: [
              'https://claude.ai/oauth/',
              'https://claude.ai/oauth/claude-client.json',
            ],
            static: [
              {
                clientId: 'cli',
                name: 'CLI',
                redirectUris: ['http://127.0.0.1/cb'],
              },
            ],
          },
        },
        publicUrl: 'https://docs.example.com/',
      }),
    ).toEqual([]);
  });

  it('needs nothing while disabled', () => {
    expect(
      issues({
        authorizationServer: { enabled: false },
        publicUrl: undefined,
        auth: { modes: ['keys'] },
      }),
    ).toEqual([]);
  });

  /** A broken config: its name, what it sets, and the issues expected. */
  type Broken = [string, Record<string, unknown>, string[][]];
  const broken: Broken[] = [
    [
      'no grantDir',
      { authorizationServer: { enabled: true } },
      [
        [
          'authorizationServer.grantDir',
          'authorizationServer.grantDir is required when the authorization server is enabled',
        ],
      ],
    ],
    [
      'no publicUrl',
      { authorizationServer: enabled, publicUrl: undefined },
      [
        [
          'publicUrl',
          'publicUrl is required when the authorization server is enabled',
        ],
      ],
    ],
    ...[
      'https://docs.example.com/jeeves',
      'https://docs.example.com/?x=1',
      'https://docs.example.com/?',
      'https://docs.example.com/#top',
      'https://u:p@docs.example.com',
    ].map((publicUrl): Broken => [
      `publicUrl ${publicUrl}`,
      { authorizationServer: enabled, publicUrl },
      [
        [
          'publicUrl',
          'publicUrl must be an origin with no path (https://host[:port]) when the authorization server is enabled',
        ],
      ],
    ]),
    [
      'no sessionSecret',
      { authorizationServer: enabled, auth: { modes: ['keys'] } },
      [
        [
          'auth.sessionSecret',
          'auth.sessionSecret is required when the authorization server is enabled',
        ],
      ],
    ],
  ];

  it.each(broken)('refuses %s', (_name, extra, expected) => {
    expect(issues(extra)).toEqual(expected);
  });

  it.each([
    'claude.ai',
    'http://claude.ai/oauth/',
    'https://claude.ai/oauth/?x=1',
    'https://claude.ai/oauth/#x',
    'https://u@claude.ai/oauth/',
  ])('refuses the clients.allow entry %s', (entry) => {
    expect(
      issues({
        authorizationServer: {
          clients: { allow: ['https://ok.example/c/', entry] },
        },
      }),
    ).toEqual([
      [
        'authorizationServer.clients.allow.1',
        'Each clients.allow entry must be an https URL with no query, fragment or user info',
      ],
    ]);
  });

  it.each([
    'https://claude.ai',
    'https://claude.ai/',
    'https://claude.ai:443',
    'https://CLAUDE.AI/',
    'https://claude.ai/oauth/..',
  ])(
    'refuses the bare origin %s as a clients.allow entry: it would admit every client on the host',
    (entry) => {
      expect(
        issues({ authorizationServer: { clients: { allow: [entry] } } }),
      ).toEqual([
        [
          'authorizationServer.clients.allow.0',
          'A clients.allow entry needs a path: a client_id URL, or a prefix ending in / (https://host/path/). A bare origin would admit every client document on that host',
        ],
      ]);
    },
  );

  it.each([
    ['a TTL under a minute', { accessTokenTtlSeconds: 59 }],
    ['a TTL over a day', { accessTokenTtlSeconds: 86401 }],
    ['zero idle days', { grantIdleDays: 0 }],
    [
      'a static client without redirect URIs',
      { clients: { static: [{ clientId: 'c', name: 'C', redirectUris: [] }] } },
    ],
  ])('refuses %s', (_name, authorizationServer) => {
    expect(parse({ authorizationServer }).success).toBe(false);
  });
});

describe('mcp.allowedOrigins', () => {
  it.each([['*'], [['claude.ai', 'localhost']]])('accepts %j', (value) => {
    expect(
      parse({ mcp: { allowedOrigins: value } }).data?.mcp.allowedOrigins,
    ).toEqual(value);
  });

  it.each([['all'], [['']], [42]])('refuses %j', (value) => {
    expect(parse({ mcp: { allowedOrigins: value } }).success).toBe(false);
  });

  it('accepts the hostnames and scheme wildcards the origin check can match', () => {
    const value = [
      'claude.ai',
      '127.0.0.1',
      '[::1]',
      'abcdefghijklmnopabcdefghijklmnop',
      '9C6B7F4E-1A2B-4C3D-8E9F-0123456789AB',
      'xn--bcher-kva.example',
      'moz-extension://*',
    ];
    expect(
      parse({ mcp: { allowedOrigins: value } }).data?.mcp.allowedOrigins,
    ).toEqual(value);
  });

  it.each([
    'https://app.example',
    'app.example:8443',
    'app.example/',
    'App.Example',
    'https://*',
    'http://*',
    'Moz-Extension://*',
    'file://*',
    'data://*',
    'blob://*',
    'about://*',
    'a b',
    '*',
    '*.example',
    'null',
    'bücher.example',
  ])('refuses %s in the list: it would never match an Origin', (entry) => {
    expect(issues({ mcp: { allowedOrigins: ['claude.ai', entry] } })).toEqual([
      [
        'mcp.allowedOrigins.1',
        'Each mcp.allowedOrigins entry must be a hostname as browsers send it (lower case, punycode; no scheme, port or path; IPv6 in brackets), an extension id exactly as its origin spells it, or <scheme>://* for an extension scheme such as moz-extension://*',
      ],
    ]);
  });
});
