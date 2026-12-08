// @vitest-environment node
/**
 * What signs an upload link (Decisions 105, 113): an MCP key the insider's MCP seed, a machine key its own seed, a browser session the login seed with its session cut-offs; and nothing for an identity whose insider is gone or has no MCP seed, which the handler answers 401.
 */

import { describe, expect, it, vi } from 'vitest';

vi.mock('./mcpFence.js', () => ({ mcpFence: () => [] }));

const { computeUploadLinkKey, uploadLinkQuery, uploadLinkSignerOf } =
  await import('./uploadLinks.js');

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

  it('signs a grant with the login seed and its cut-offs, bound to the grant (spec 3.19 §5.4)', () => {
    expect(
      uploadLinkSignerOf(config([insider], 'all'), {
        ...(identity('grant') as object),
        grantId: 'g-1',
      } as never),
    ).toEqual({ seed: 'login', cutoff: 'all/own', grantId: 'g-1' });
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

describe('the key and query of an upload link', () => {
  // Expected keys computed outside this code, from the format the module
  // documents: HMAC-SHA256 under HMAC-SHA256(seed, 'jeeves-server:upload-
  // link') of `path|exp|mode|sha|cutoff`, cut to 32 hex characters. A
  // format change would end every link already issued.
  const SHA = 'ab'.repeat(32);
  const EXP = '4102444800000';

  it('keeps the key format of create and replace links', () => {
    expect(
      computeUploadLinkKey(
        { seed: 'seed', cutoff: '' },
        { path: '/d/a.bin', exp: EXP, mode: 'create' },
      ),
    ).toBe('336e6c2acd29ae1dd321a8821ee337fc');
    expect(
      computeUploadLinkKey(
        { seed: 'seed', cutoff: 'all/own' },
        { path: 'd/a.bin/', exp: EXP, mode: 'replace', sha256: SHA },
      ),
    ).toBe('37f516ef968db8c38cc0f1bffe6ee266');
  });

  it("signs a grant's link under its own label, over the grant id", () => {
    const terms = { path: '/d/a.bin', exp: EXP, mode: 'create' } as const;
    const signer = { seed: 'seed', cutoff: 'all/own' };
    expect(computeUploadLinkKey({ ...signer, grantId: 'g-1' }, terms)).toBe(
      '024a1bf157abc9e1815a2e9d8319acd9',
    );
    expect(computeUploadLinkKey({ ...signer, grantId: 'g-2' }, terms)).not.toBe(
      '024a1bf157abc9e1815a2e9d8319acd9',
    );
    expect(computeUploadLinkKey(signer, terms)).not.toBe(
      '024a1bf157abc9e1815a2e9d8319acd9',
    );
  });

  it('carries replace=1 and the hash only on a replace link', () => {
    expect(
      uploadLinkQuery('K', { path: '/d/a.bin', exp: EXP, mode: 'create' }),
    ).toBe(`k=K&exp=${EXP}`);
    expect(
      uploadLinkQuery('K', {
        path: '/d/a.bin',
        exp: EXP,
        mode: 'replace',
        sha256: SHA,
      }),
    ).toBe(`k=K&exp=${EXP}&replace=1&expectedSha256=${SHA}`);
  });
});
