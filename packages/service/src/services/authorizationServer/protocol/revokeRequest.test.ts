import { describe, expect, it } from 'vitest';

import { parseRevokeRequest } from './revokeRequest.js';
import { oauthErrorSchema } from './schemas.js';

describe('parseRevokeRequest (RFC 7009)', () => {
  it('answers a repeated parameter with an odd name with a sendable error body', () => {
    const result = parseRevokeRequest({ token: 't', 'x"\n': ['1', '2'] });
    expect(result).toMatchObject({ ok: false });
    expect(oauthErrorSchema.safeParse(!result.ok && result.error).success).toBe(
      true,
    );
  });

  it('returns the token, hint and client', () => {
    expect(
      parseRevokeRequest({
        token: 't0ken',
        token_type_hint: 'refresh_token',
        client_id: 'https://claude.ai/c.json',
      }),
    ).toEqual({
      ok: true,
      request: {
        token: 't0ken',
        tokenTypeHint: 'refresh_token',
        clientId: 'https://claude.ai/c.json',
      },
    });
  });

  it('ignores an unknown hint and allows no client_id', () => {
    expect(
      parseRevokeRequest({ token: 't0ken', token_type_hint: 'id_token' }),
    ).toEqual({
      ok: true,
      request: {
        token: 't0ken',
        tokenTypeHint: undefined,
        clientId: undefined,
      },
    });
  });

  it.each([
    ['not an object', null],
    ['no token', { client_id: 'x' }],
    ['an empty token', { token: '' }],
    ['a repeated token', { token: ['a', 'b'] }],
  ])('refuses %s as invalid_request', (_name, body) => {
    expect(parseRevokeRequest(body)).toMatchObject({
      ok: false,
      error: { error: 'invalid_request' },
    });
  });
});
