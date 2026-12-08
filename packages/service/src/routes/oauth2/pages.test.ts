import { describe, expect, it } from 'vitest';

import { redirectWith } from './pages.js';

describe('redirectWith', () => {
  it('adds the answer to the query, leaving out undefined values', () => {
    expect(
      redirectWith('https://c.example/cb', {
        code: 'abc',
        state: undefined,
        iss: 'https://docs.example.com',
      }),
    ).toBe('https://c.example/cb?code=abc&iss=https%3A%2F%2Fdocs.example.com');
  });

  it('keeps the query the redirect URI has', () => {
    expect(redirectWith('http://localhost:5/cb?t=a', { error: 'x y' })).toBe(
      'http://localhost:5/cb?t=a&error=x+y',
    );
  });
});
