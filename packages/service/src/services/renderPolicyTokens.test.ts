/**
 * Export render-policy tokens: a token yields the policy it was issued for
 * until it expires or is revoked; anything else yields the narrowest.
 */

import { describe, expect, it } from 'vitest';

import {
  issueRenderPolicyToken,
  redeemRenderPolicyToken,
  revokeRenderPolicyToken,
} from './renderPolicyTokens.js';

describe('render-policy tokens', () => {
  it('yields the issued policy while the token lives', () => {
    const token = issueRenderPolicyToken('unrestricted', 1000, 5000);
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(redeemRenderPolicyToken(token, 5999)).toBe('unrestricted');
  });

  it('yields the narrowest policy once expired, revoked, or for an unknown token', () => {
    const expiring = issueRenderPolicyToken('unrestricted', 1000, 5000);
    expect(redeemRenderPolicyToken(expiring, 6000)).toBe('restricted');
    const revoked = issueRenderPolicyToken('unrestricted', 1000, 5000);
    revokeRenderPolicyToken(revoked);
    expect(redeemRenderPolicyToken(revoked, 5001)).toBe('restricted');
    expect(redeemRenderPolicyToken('f'.repeat(64), 5001)).toBe('restricted');
  });

  it('issues a different token each time and sweeps expired ones', () => {
    const first = issueRenderPolicyToken('unrestricted', 10, 0);
    const second = issueRenderPolicyToken('unrestricted', 10, 100);
    expect(second).not.toBe(first);
    // Swept when the second was issued: gone even at a time it was alive.
    expect(redeemRenderPolicyToken(first, 5)).toBe('restricted');
    expect(redeemRenderPolicyToken(second, 105)).toBe('unrestricted');
  });
});
