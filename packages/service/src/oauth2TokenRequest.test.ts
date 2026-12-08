// @vitest-environment node
/**
 * The token request itself at `POST /oauth2/token` (spec 3.19 §6.5; Decision 155): every error of §6.5 that comes before a code or refresh token is looked at, as an RFC 6749 body with `Cache-Control: no-store` (`invalid_client` a 400): a body that isn't a form, missing parameters, an unsupported grant type, a client no longer allowed, an unknown resource; and 404 while the authorization server is off.
 */

import { describe, expect, it } from 'vitest';

import {
  disableAuthorizationServer,
  TEST_CLIENT_ID,
} from './testing/grantWire.js';
import { REDIRECT_URI, useOAuthWire } from './testing/oauth2Client.js';
import {
  oauthErrorOf as errorOf,
  oauthFailure as failed,
} from './testing/oauth2Replies.js';

const fx = useOAuthWire();

describe('the token request itself', () => {
  it('must be form-encoded (invalid_request), JSON included', async () => {
    for (const [type, payload] of [
      ['application/json', JSON.stringify({ grant_type: 'refresh_token' })],
      ['application/json', '{not json'],
      ['text/plain', 'grant_type=refresh_token'],
    ]) {
      const res = await fx.mcp.wire.app.inject({
        method: 'POST',
        url: '/oauth2/token',
        headers: { 'content-type': type },
        payload,
      });
      expect(errorOf(res)).toEqual(failed('invalid_request'));
      expect(res.json()).toMatchObject({
        error_description: 'the body must be form-encoded',
      });
    }
    const empty = await fx.mcp.wire.app.inject({
      method: 'POST',
      url: '/oauth2/token',
    });
    expect(errorOf(empty)).toEqual(failed('invalid_request'));
  });

  it.each([
    ['no grant_type', {}, 'invalid_request'],
    [
      'an unknown grant_type',
      { grant_type: 'password' },
      'unsupported_grant_type',
    ],
    [
      'client_credentials',
      { grant_type: 'client_credentials' },
      'unsupported_grant_type',
    ],
    [
      'a code request without its verifier',
      {
        grant_type: 'authorization_code',
        code: 'c',
        redirect_uri: REDIRECT_URI,
        client_id: TEST_CLIENT_ID,
      },
      'invalid_request',
    ],
    [
      'an unknown client',
      {
        grant_type: 'refresh_token',
        refresh_token: 'r',
        client_id: 'https://evil.example/c.json',
      },
      'invalid_client',
    ],
    [
      'an unknown resource',
      {
        grant_type: 'refresh_token',
        refresh_token: 'r',
        client_id: TEST_CLIENT_ID,
        resource: 'https://wire.test/other',
      },
      'invalid_target',
    ],
    [
      'a refresh token nobody holds',
      {
        grant_type: 'refresh_token',
        refresh_token: 'r',
        client_id: TEST_CLIENT_ID,
      },
      'invalid_grant',
    ],
  ])('answers %s', async (_name, fields, error) => {
    expect(errorOf(await fx.client.token(fields))).toEqual(failed(error));
  });

  it('answers 404 while the authorization server is off', async () => {
    disableAuthorizationServer(fx.mcp);
    const res = await fx.client.token({ grant_type: 'refresh_token' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'SERVER_NOT_FOUND' });
  });
});
