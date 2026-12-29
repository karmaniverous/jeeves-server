import { describe, expect, it } from 'vitest';

import {
  computeDeepShareKey,
  computeInsiderKey,
  computeMcpKey,
  computeOutsiderKeyWithExpiry,
  computePathKey,
  timingSafeEqual,
} from './index.js';

const SEED = 'test-api-key-12345';
const EXPIRY = 1700000000000;

describe('link keys (re-exported from @karmaniverous/jeeves)', () => {
  it.for([
    [SEED, '/foo/bar', '472ea1e2d5279dc4c890af12c5066fa6'],
    [SEED, '/Foo/Bar/', '472ea1e2d5279dc4c890af12c5066fa6'],
    [SEED, '/baz/qux', 'c5eb7d57fbb2f0167de687344d74d0c4'],
    ['api-key-1', '/foo/bar', 'a7f701cbea2295df3ffbac0473b253cd'],
    ['api-key-2', '/foo/bar', 'b77bd2cca12c3aab55d0d6021dfb3e1f'],
    [SEED, '///', 'a4debb563f182527222c45adadcb77fd'],
  ] as const)(
    'computePathKey(%s, %s) is %s',
    {
      meta: {
        harm: 'broken-upgrade',
        catches: 'Page links that were sent out earlier stop opening.',
      },
    },
    ([seed, path, key]) => {
      expect(computePathKey(seed, path)).toBe(key);
    },
  );

  it.for([
    [SEED, '355bee14c1157e323470b5eca15f93e2'],
    ['api-key-1', 'fb5b03316b850a75779df5f6072ffce9'],
    ['api-key-2', 'df921e68ca274cab2a44180f4008865f'],
  ] as const)(
    'computeInsiderKey(%s) is %s',
    {
      meta: {
        harm: 'broken-upgrade',
        catches: 'The keys that people and services have in use stop working.',
      },
    },
    ([seed, key]) => {
      expect(computeInsiderKey(seed)).toBe(key);
    },
  );

  it.for([
    [EXPIRY, 'c0244090e57629bbe84a4e42d8c747d6'],
    [String(EXPIRY), 'c0244090e57629bbe84a4e42d8c747d6'],
    [1800000000000, '40b21f64f6c6465bdef42a6056d4f476'],
  ] as const)(
    'computeOutsiderKeyWithExpiry(seed, /foo/bar, %s) is %s',
    {
      meta: {
        harm: 'broken-upgrade',
        catches:
          'Links with an expiry that were sent out earlier stop opening.',
      },
    },
    ([expiry, key]) => {
      expect(computeOutsiderKeyWithExpiry(SEED, '/foo/bar', expiry)).toBe(key);
    },
  );
});

describe('computeDeepShareKey', () => {
  // HMAC-SHA256 of `path|depth|dirs|stack|exp` (path lower-cased, slashes
  // trimmed), first 32 hex characters.
  it.for([
    [
      '/Foo/Bar/',
      { depth: 2, dirs: true, stack: 'STACK', exp: String(EXPIRY) },
      '6c23e70b09686405431c930acd07067c',
    ],
    [
      'foo/bar',
      { depth: 1, dirs: false, stack: '' },
      '55e716ef1496225e21be45d41127fb5b',
    ],
  ] as const)(
    'signs %s %o as %s',
    {
      meta: {
        harm: 'broken-upgrade',
        catches:
          'Links that also open linked pages, sent out earlier, stop opening.',
      },
    },
    ([path, params, key]) => {
      expect(computeDeepShareKey(SEED, path, params)).toBe(key);
    },
  );
});

describe('timingSafeEqual', () => {
  it(
    'is true only for equal strings, false for different lengths',
    {
      meta: { harm: 'access', catches: 'A wrong key counts as the right one.' },
    },
    () => {
      expect(timingSafeEqual('abc', 'abc')).toBe(true);
      expect(timingSafeEqual('abc', 'abd')).toBe(false);
      expect(timingSafeEqual('abc', 'abcd')).toBe(false);
    },
  );
});

describe('computeMcpKey (Decision 38)', () => {
  it(
    'is HMAC-SHA256 of its own label, keyed with the MCP seed',
    {
      meta: {
        harm: 'broken-upgrade',
        catches: 'The MCP keys that people have in their clients stop working.',
      },
    },
    () => {
      // Computed with node:crypto, outside this module.
      expect(computeMcpKey('mcp-seed-1')).toBe(
        'a00b32ac06663c353288f05c14c7b592297d411f8efdd727f51a4f721ad7ae86',
      );
    },
  );
});
