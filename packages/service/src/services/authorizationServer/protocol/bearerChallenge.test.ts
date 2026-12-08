import { describe, expect, it } from 'vitest';

import { bearerChallenge } from './bearerChallenge.js';

const resourceMetadata =
  'https://files.example.com/.well-known/oauth-protected-resource/mcp';

describe('bearerChallenge', () => {
  it('names the resource metadata when no token was sent', () => {
    expect(bearerChallenge({ resourceMetadata })).toBe(
      `Bearer resource_metadata="${resourceMetadata}"`,
    );
  });

  it('appends the error when a token was sent (spec §6.3)', () => {
    expect(bearerChallenge({ resourceMetadata, error: 'invalid_token' })).toBe(
      `Bearer resource_metadata="${resourceMetadata}", error="invalid_token"`,
    );
  });

  it('writes every parameter in order', () => {
    expect(
      bearerChallenge({
        resourceMetadata,
        error: 'insufficient_scope',
        errorDescription: 'needs write',
        scope: 'write',
      }),
    ).toBe(
      `Bearer resource_metadata="${resourceMetadata}", error="insufficient_scope", error_description="needs write", scope="write"`,
    );
  });

  it.each([
    ['a quote', { errorDescription: 'say "hi"' }],
    ['a backslash', { errorDescription: 'a\\b' }],
    ['a line break', { scope: 'read\r\nX-Evil: 1' }],
    ['a quote in the URL', { resourceMetadata: 'https://x.example/"' }],
    ['an unknown error', { error: 'invalid_grant' }],
  ])('refuses %s, which would break the header', (_name, change) => {
    expect(() =>
      bearerChallenge({ resourceMetadata, ...change } as never),
    ).toThrow();
  });
});
