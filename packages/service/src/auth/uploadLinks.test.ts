// @vitest-environment node
/**
 * What signs an upload link (Decisions 105, 113): an MCP key the insider's MCP seed, a machine key its own seed, a browser session the login seed with its session cut-offs; and nothing for an identity whose insider is gone or has no MCP seed, which the handler answers 401.
 */

import { describe, expect, it, vi } from 'vitest';

vi.mock('./mcpFence.js', () => ({ mcpFence: () => [] }));

const { uploadLinkSignerOf } = await import('./uploadLinks.js');

type Config = Parameters<typeof uploadLinkSignerOf>[0];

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

describe('uploadLinkSignerOf', () => {
  it('signs an MCP key with the MCP seed, a session with the login seed and its cut-offs', () => {
    expect(uploadLinkSignerOf(config([insider]), identity('mcpKey'))).toEqual({
      seed: 'mcp',
      cutoff: '',
    });
    expect(
      uploadLinkSignerOf(config([insider], 'all'), identity('session')),
    ).toEqual({ seed: 'login', cutoff: 'all/own' });
  });

  it('signs a machine key with its own seed, whatever the insiders', () => {
    expect(
      uploadLinkSignerOf(config([]), {
        kind: 'machineKey',
        name: 'primary',
        seed: 'machine',
        scopes: [],
      }),
    ).toEqual({ seed: 'machine', cutoff: '' });
  });

  it('signs nothing for an insider no longer configured, or an MCP key without an MCP seed', () => {
    expect(uploadLinkSignerOf(config([]), identity('session'))).toBeUndefined();
    expect(
      uploadLinkSignerOf(
        config([{ ...insider, mcpSeed: undefined }]),
        identity('mcpKey'),
      ),
    ).toBeUndefined();
  });
});
