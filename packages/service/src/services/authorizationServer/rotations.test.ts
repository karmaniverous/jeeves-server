/**
 * The rotation memory (Decision 130): a grant's last rotation, recalled for the token it replaced within the 30-second grace and never after, and forgotten with the grant.
 */

import { describe, expect, it } from 'vitest';

import type { TokenPair } from './grants.js';
import { createRecentRotations, REFRESH_GRACE_MS } from './rotations.js';

const pair: TokenPair = {
  accessToken: 'a',
  refreshToken: 'r',
  expiresIn: 3600,
  permission: 'read',
};

describe('createRecentRotations', () => {
  it('has a 30-second grace', () => {
    expect(REFRESH_GRACE_MS).toBe(30_000);
  });

  it('recalls the pair for the replaced token until the grace ends', () => {
    const rotations = createRecentRotations();
    rotations.remember('g', 'old', pair, 30_000);
    expect(rotations.recall('g', 'old', 29_999)).toBe(pair);
    expect(rotations.recall('g', 'old', 30_000)).toBeUndefined();
  });

  it('recalls nothing for another token or another grant', () => {
    const rotations = createRecentRotations();
    rotations.remember('g', 'old', pair, 30_000);
    expect(rotations.recall('g', 'other', 0)).toBeUndefined();
    expect(rotations.recall('h', 'old', 0)).toBeUndefined();
  });

  it("keeps a grant's last rotation only, and forgets it with the grant", () => {
    const rotations = createRecentRotations();
    const next = { ...pair, accessToken: 'b' };
    rotations.remember('g', 'old', pair, 30_000);
    rotations.remember('g', 'newer', next, 60_000);
    expect(rotations.recall('g', 'old', 0)).toBeUndefined();
    expect(rotations.recall('g', 'newer', 0)).toBe(next);
    rotations.forget('g');
    expect(rotations.recall('g', 'newer', 0)).toBeUndefined();
  });
});
