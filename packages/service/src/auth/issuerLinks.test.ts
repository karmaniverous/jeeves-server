// @vitest-environment node
/**
 * What signs a link that acts as its issuer (Decisions 105, 113): an MCP key the insider's MCP seed, a machine key its own seed, a browser session the login seed with its session cut-offs; and nothing for an identity whose insider is gone or has no MCP seed, which the handlers answer 401.
 */

import { describe, expect, it } from 'vitest';

import { linkSignerOf } from './issuerLinks.js';

type Config = Parameters<typeof linkSignerOf>[0];

const config = (insiders: object[], sessionsValidFrom?: string): Config =>
  ({ resolvedInsiders: insiders, sessionsValidFrom }) as unknown as Config;

const insider = {
  email: 'a@x.test',
  seed: 'login',
  scopes: null,
  keyCreatedAt: null,
  mcpSeed: 'mcp',
  sessionsValidFrom: 'own',
};

const identity = (kind: string, seed = 'login') =>
  ({ kind, name: 'a@x.test', email: 'a@x.test', seed, scopes: [] }) as never;

describe('linkSignerOf', () => {
  it('signs an MCP key with the MCP seed, a session with the login seed and its cut-offs', () => {
    expect(linkSignerOf(config([insider]), identity('mcpKey'))).toEqual({
      seed: 'mcp',
      cutoff: '',
    });
    expect(linkSignerOf(config([insider], 'all'), identity('session'))).toEqual(
      { seed: 'login', cutoff: 'all/own' },
    );
  });

  it('signs a grant with the login seed and its cut-offs, bound to the grant (spec 3.19 §5.4)', () => {
    expect(
      linkSignerOf(config([insider], 'all'), {
        ...(identity('grant') as object),
        grantId: 'g-1',
      } as never),
    ).toEqual({ seed: 'login', cutoff: 'all/own', grantId: 'g-1' });
  });

  it('signs a machine key with its own seed, whatever the insiders', () => {
    expect(
      linkSignerOf(config([]), {
        kind: 'machineKey',
        name: 'primary',
        seed: 'machine',
        scopes: [],
      }),
    ).toEqual({ seed: 'machine', cutoff: '' });
  });

  it('signs nothing for an insider no longer configured, or an MCP key without an MCP seed', () => {
    expect(linkSignerOf(config([]), identity('session'))).toBeUndefined();
    expect(
      linkSignerOf(
        config([{ ...insider, mcpSeed: undefined }]),
        identity('mcpKey'),
      ),
    ).toBeUndefined();
  });
});
