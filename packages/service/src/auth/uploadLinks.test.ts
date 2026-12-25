// @vitest-environment node
/**
 * The key and query of an upload link: their formats, which every link already issued depends on (what signs one is in `issuerLinks.test.ts`).
 */

import { describe, expect, it } from 'vitest';

import { computeUploadLinkKey, uploadLinkQuery } from './uploadLinks.js';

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
