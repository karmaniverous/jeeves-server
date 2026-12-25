/**
 * `encodeUrlPath`, which `GET /api/resolve-path` builds its URLs with.
 */

import { describe, expect, it } from 'vitest';

import { encodeUrlPath } from '../../util/platform.js';

describe('encodeUrlPath', () => {
  it('encodes spaces and parentheses', () => {
    expect(encodeUrlPath('j/slack/ax-legal-ip (C0BBG5VH147)/notes.md')).toBe(
      'j/slack/ax-legal-ip%20(C0BBG5VH147)/notes.md',
    );
  });

  it('preserves leading slash', () => {
    expect(encodeUrlPath('/j/test file.md')).toBe('/j/test%20file.md');
  });

  it('leaves clean paths unchanged', () => {
    expect(encodeUrlPath('j/domains/test.md')).toBe('j/domains/test.md');
  });

  it('handles empty segments', () => {
    expect(encodeUrlPath('/j//test.md')).toBe('/j//test.md');
  });
});
