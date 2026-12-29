import { describe, expect, it } from 'vitest';

import {
  computeDeepShareKey,
  computeMcpKey,
  timingSafeEqual,
} from './index.js';

const SEED = 'test-api-key-12345';
const EXPIRY = 1700000000000;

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
