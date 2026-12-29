import { describe, expect, it } from 'vitest';

import { sanitizeReturnTo } from './resolve.js';

describe('sanitizeReturnTo', () => {
  it(
    'rejects protocol-relative URLs',
    {
      meta: {
        harm: 'access',
        catches:
          'A sign-in link leads the person to another website afterwards.',
      },
    },
    () => {
      expect(sanitizeReturnTo('//evil.com')).toBe('/browse');
    },
  );

  it.each([
    '/\\evil.com',
    '/\\/evil.com',
    '/browse\\..\\x',
    '/\t/evil.com',
    '/\n/evil.com',
    '/\r/evil.com',
    '/\u007f',
  ])(
    'rejects %j: a browser reads a backslash as / and strips control characters (#351 owner decision 7)',
    {
      meta: {
        harm: 'access',
        catches:
          'A sign-in link hides another website behind backslashes or invisible characters.',
      },
    },
    (raw) => {
      expect(sanitizeReturnTo(raw)).toBe('/browse');
    },
  );

  it(
    'rejects absolute http URLs',
    {
      meta: {
        harm: 'access',
        catches:
          'A sign-in link leads the person to another website afterwards.',
      },
    },
    () => {
      expect(sanitizeReturnTo('https://evil.com')).toBe('/browse');
    },
  );
});
