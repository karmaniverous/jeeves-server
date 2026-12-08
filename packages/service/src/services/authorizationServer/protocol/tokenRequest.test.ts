import { describe, expect, it } from 'vitest';

import { oauthErrorSchema } from './schemas.js';
import { parseTokenRequest } from './tokenRequest.js';

const clientId = 'https://claude.ai/oauth/claude-client.json';
const codeBody = {
  grant_type: 'authorization_code',
  code: 'c0de',
  redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
  client_id: clientId,
  code_verifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
  resource: 'https://f.example/mcp',
};
const refreshBody = {
  grant_type: 'refresh_token',
  refresh_token: 'r3fresh',
  client_id: clientId,
};

describe('parseTokenRequest', () => {
  it.each(['a"b', 'a\\b', 'a\nb', 'é'])(
    'answers a repeated parameter named %j with a sendable error body',
    (name) => {
      const result = parseTokenRequest({ ...codeBody, [name]: ['1', '2'] });
      expect(result).toMatchObject({
        ok: false,
        error: { error: 'invalid_request' },
      });
      expect(
        oauthErrorSchema.safeParse(!result.ok && result.error).success,
      ).toBe(true);
    },
  );

  it('returns an authorization-code request', () => {
    expect(parseTokenRequest(codeBody)).toEqual({
      ok: true,
      request: {
        grantType: 'authorization_code',
        code: 'c0de',
        redirectUri: codeBody.redirect_uri,
        clientId,
        codeVerifier: codeBody.code_verifier,
        resource: codeBody.resource,
      },
    });
  });

  it('returns a refresh request and ignores its scope (Decision 141)', () => {
    expect(
      parseTokenRequest({ ...refreshBody, scope: 'destructive "bad' }),
    ).toEqual({
      ok: true,
      request: {
        grantType: 'refresh_token',
        refreshToken: 'r3fresh',
        clientId,
        resource: undefined,
      },
    });
  });

  it.each([
    ['not an object', 'grant_type=x', 'invalid_request'],
    [
      'no grant_type',
      { ...codeBody, grant_type: undefined },
      'invalid_request',
    ],
    [
      'the password grant',
      { ...codeBody, grant_type: 'password' },
      'unsupported_grant_type',
    ],
    [
      'client_credentials',
      { ...codeBody, grant_type: 'client_credentials' },
      'unsupported_grant_type',
    ],
    ['a code without code', { ...codeBody, code: '' }, 'invalid_request'],
    [
      'a code without redirect_uri',
      { ...codeBody, redirect_uri: undefined },
      'invalid_request',
    ],
    [
      'a code without client_id',
      { ...codeBody, client_id: undefined },
      'invalid_request',
    ],
    [
      'a code without code_verifier',
      { ...codeBody, code_verifier: undefined },
      'invalid_request',
    ],
    [
      'a refresh without refresh_token',
      { ...refreshBody, refresh_token: undefined },
      'invalid_request',
    ],
    [
      'a refresh without client_id',
      { ...refreshBody, client_id: undefined },
      'invalid_request',
    ],
    ['a repeated code', { ...codeBody, code: ['a', 'b'] }, 'invalid_request'],
    ['a relative resource', { ...codeBody, resource: 'mcp' }, 'invalid_target'],
    [
      'two resources',
      { ...codeBody, resource: ['https://a.example/', 'https://b.example/'] },
      'invalid_target',
    ],
  ])('refuses %s', (_name, body, error) => {
    expect(parseTokenRequest(body)).toEqual({
      ok: false,
      error: { error, error_description: expect.any(String) as string },
    });
  });
});
