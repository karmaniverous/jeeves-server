import { describe, expect, it } from 'vitest';

import { parseAuthorizeRequest } from './authorizeRequest.js';
import { oauthErrorSchema } from './schemas.js';

const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
const query = {
  response_type: 'code',
  client_id: 'https://claude.ai/oauth/claude-client.json',
  redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
  state: 'xyz',
  code_challenge: challenge,
  code_challenge_method: 'S256',
  scope: 'write offline_access',
  resource: 'https://f.example/mcp',
};
const supported = {
  scopesSupported: ['read', 'write', 'destructive', 'offline_access'],
};

describe('parseAuthorizeRequest', () => {
  it('returns the typed request', () => {
    expect(parseAuthorizeRequest(query, supported)).toEqual({
      ok: true,
      request: {
        responseType: 'code',
        clientId: query.client_id,
        redirectUri: query.redirect_uri,
        state: 'xyz',
        codeChallenge: challenge,
        codeChallengeMethod: 'S256',
        scopes: ['write', 'offline_access'],
        resource: query.resource,
      },
    });
  });

  it('accepts a request without scope, resource or state', () => {
    const result = parseAuthorizeRequest({
      ...query,
      scope: undefined,
      resource: undefined,
      state: undefined,
    });
    expect(result).toMatchObject({
      ok: true,
      request: { scopes: [], resource: undefined, state: undefined },
    });
  });

  it.each([
    ['client_id', { ...query, client_id: ['a', 'b'] }],
    ['redirect_uri', { ...query, redirect_uri: ['https://a/', 'https://b/'] }],
  ])('names a repeated %s', (name, input) => {
    expect(parseAuthorizeRequest(input)).toMatchObject({
      redirectable: false,
      error: { error_description: `${name} is repeated` },
    });
  });

  it.each([
    ['the query is not an object', 'x'],
    ['client_id is missing', { ...query, client_id: undefined }],
    ['client_id is repeated', { ...query, client_id: ['a', 'b'] }],
    ['redirect_uri is missing', { ...query, redirect_uri: '' }],
    [
      'redirect_uri is repeated',
      { ...query, redirect_uri: ['https://a/', 'https://b/'] },
    ],
    ['redirect_uri is not a URL', { ...query, redirect_uri: '/callback' }],
  ])('never redirects when %s', (_name, input) => {
    expect(parseAuthorizeRequest(input)).toMatchObject({
      ok: false,
      redirectable: false,
      error: { error: 'invalid_request' },
    });
  });

  it.each([
    ['client_id is missing', { ...query, client_id: undefined }, undefined],
    ['client_id is repeated', { ...query, client_id: ['a', 'b'] }, undefined],
    [
      'redirect_uri is missing',
      { ...query, redirect_uri: '' },
      query.client_id,
    ],
    [
      'redirect_uri is not a URL',
      { ...query, redirect_uri: '/callback' },
      query.client_id,
    ],
    [
      'redirect_uri is repeated',
      { ...query, redirect_uri: [query.redirect_uri, 'https://x.example/cb'] },
      query.client_id,
    ],
    [
      'client_id is sent again empty',
      { ...query, client_id: [query.client_id, ''], redirect_uri: undefined },
      query.client_id,
    ],
  ])(
    'names the client_id only when it was accepted: %s',
    (_name, input, clientId) => {
      const result = parseAuthorizeRequest(input);
      expect(
        result.ok || result.redirectable ? 'redirectable' : result.clientId,
      ).toBe(clientId);
    },
  );

  it.each([
    [
      'response_type is missing',
      { response_type: undefined },
      'invalid_request',
    ],
    [
      'response_type is token',
      { response_type: 'token' },
      'unsupported_response_type',
    ],
    [
      'code_challenge is missing',
      { code_challenge: undefined },
      'invalid_request',
    ],
    [
      'code_challenge is malformed',
      { code_challenge: 'short' },
      'invalid_request',
    ],
    [
      'the method is plain',
      { code_challenge_method: 'plain' },
      'invalid_request',
    ],
    [
      'the method is missing',
      { code_challenge_method: undefined },
      'invalid_request',
    ],
    [
      'a parameter is repeated',
      { response_type: ['code', 'code'] },
      'invalid_request',
    ],
    ['a scope is unsupported', { scope: 'read admin' }, 'invalid_scope'],
    [
      'the resource has a fragment',
      { resource: 'https://f.example/mcp#x' },
      'invalid_target',
    ],
    [
      'two resources are named',
      { resource: ['https://a.example/', 'https://b.example/'] },
      'invalid_target',
    ],
  ])('redirects with the error when %s', (_name, change, error) => {
    expect(parseAuthorizeRequest({ ...query, ...change }, supported)).toEqual({
      ok: false,
      redirectable: true,
      clientId: query.client_id,
      redirectUri: query.redirect_uri,
      state: 'xyz',
      error: { error, error_description: expect.any(String) as string },
    });
  });

  it('redirects a repeated parameter with an odd name with a sendable error', () => {
    const result = parseAuthorizeRequest({
      ...query,
      'x"\r\nLocation': ['1', '2'],
    });
    expect(result).toMatchObject({ ok: false, redirectable: true });
    expect(oauthErrorSchema.safeParse(!result.ok && result.error).success).toBe(
      true,
    );
  });

  it('drops a repeated state from the redirect', () => {
    const result = parseAuthorizeRequest({ ...query, state: ['a', 'b'] });
    expect(result).toMatchObject({
      ok: false,
      redirectable: true,
      error: { error: 'invalid_request' },
    });
    expect(result).not.toHaveProperty('state');
  });

  it('accepts any scope when no list is given', () => {
    expect(parseAuthorizeRequest({ ...query, scope: 'admin' })).toMatchObject({
      ok: true,
      request: { scopes: ['admin'] },
    });
  });
});
