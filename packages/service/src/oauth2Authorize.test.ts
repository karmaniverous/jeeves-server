// @vitest-environment node
/**
 * `/oauth2/authorize` and its continue page through the real app (spec 3.19 §5.1, §6.5): a client or redirect that can't be trusted gets an HTML page naming the `client_id` (logged as `grant_refused`), never a redirect; later errors go back to the redirect URI with `state` and `iss`; a valid request is held and the browser sent to the short continue URL, which shows the sign-in page without a session and the consent page (framing refused, one level, `write` by default) with one. Everything answers 404 while the authorization server is off.
 */

import { describe, expect, it } from 'vitest';

import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  TEST_CLIENT_ID,
} from './testing/grantWire.js';
import {
  authorizeQuery,
  enableOAuth,
  eventsOf,
  ISSUER,
  locationParams,
  pkcePair,
  REDIRECT_URI,
  requestIdOf,
  sessionOf,
  useOAuthWire,
} from './testing/oauth2Client.js';

const fx = useOAuthWire();
const { challenge } = pkcePair();

/** The admin's events of a kind, read through the API. */
const events = (kind: string) => eventsOf(fx.mcp, kind);

describe('GET /oauth2/authorize: before any redirect', () => {
  it.each([
    ['no client_id', ''],
    ['a repeated client_id', '&client_id=a&client_id=b'],
  ])('answers %s with a 400 page and logs nothing', async (_name, extra) => {
    const query = `${new URLSearchParams(authorizeQuery(challenge, { client_id: undefined })).toString()}${extra}`;
    const res = await fx.mcp.wire.app.inject({
      url: `/oauth2/authorize?${query}`,
    });
    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.headers.location).toBeUndefined();
    expect(res.headers['cache-control']).toBe('no-store');
    expect(await events('grant_refused')).toEqual([]);
  });

  it('refuses an unlisted client by name without fetching, logging notAllowed', async () => {
    const res = await fx.client.authorize(
      authorizeQuery(challenge, {
        client_id: 'https://evil.example/c.json?<b>',
      }),
    );
    expect(res.statusCode).toBe(400);
    expect(res.body).toContain('https://evil.example/c.json?&lt;b&gt;');
    expect(res.body).not.toContain('<b>');
    expect(await events('grant_refused')).toEqual([
      expect.objectContaining({
        actor: 'https://evil.example/c.json?<b>',
        clientId: 'https://evil.example/c.json?<b>',
        reason: 'notAllowed',
      }),
    ]);
  });

  it('refuses a CIMD client whose document cannot be fetched (metadata)', async () => {
    await enableOAuth(fx.mcp, {
      clients: { allow: ['https://client.example/oauth/'] },
    });
    // The wire keeps fetch off the network: the fetch fails.
    const res = await fx.client.authorize(
      authorizeQuery(challenge, {
        client_id: 'https://client.example/oauth/other.json',
      }),
    );
    expect(res.statusCode).toBe(400);
    expect((await events('grant_refused'))[0]).toMatchObject({
      reason: 'metadata',
    });
  });

  it.each([
    ['not registered', 'https://client.example/other'],
    ['not a URL', 'nope'],
    ['missing', undefined],
  ])(
    'refuses a redirect_uri %s with a page, never a redirect (redirect)',
    async (_name, redirectUri) => {
      const res = await fx.client.authorize(
        authorizeQuery(challenge, {
          redirect_uri: redirectUri,
          response_type: 'token',
        }),
      );
      expect(res.statusCode).toBe(400);
      expect(res.headers.location).toBeUndefined();
      expect(res.body).toContain(TEST_CLIENT_ID);
      expect((await events('grant_refused'))[0]).toMatchObject({
        clientId: TEST_CLIENT_ID,
        reason: 'redirect',
      });
    },
  );

  it('refuses an unlisted client as notAllowed, whatever its redirect_uri', async () => {
    const res = await fx.client.authorize(
      authorizeQuery(challenge, {
        client_id: 'https://evil.example/c.json',
        redirect_uri: undefined,
      }),
    );
    expect(res.statusCode).toBe(400);
    expect((await events('grant_refused'))[0]).toMatchObject({
      reason: 'notAllowed',
    });
  });

  it('names the client_id the parser accepted, an empty repeat aside', async () => {
    const query = new URLSearchParams(
      authorizeQuery(challenge, {
        client_id: undefined,
        redirect_uri: undefined,
      }),
    );
    const res = await fx.mcp.wire.app.inject({
      url: `/oauth2/authorize?${query.toString()}&client_id=https%3A%2F%2Fevil.example%2Fc.json&client_id=`,
    });
    expect(res.statusCode).toBe(400);
    expect((await events('grant_refused'))[0]).toMatchObject({
      clientId: 'https://evil.example/c.json',
      reason: 'notAllowed',
    });
  });

  it('caps a long client_id at 300 characters in the event and the page', async () => {
    const long = `https://evil.example/${'a'.repeat(400)}`;
    const res = await fx.client.authorize(
      authorizeQuery(challenge, { client_id: long }),
    );
    expect(res.body).not.toContain(long);
    const [event] = await events('grant_refused');
    expect(Array.from(String(event['clientId']))).toHaveLength(300);
  });
});

describe('GET /oauth2/authorize: back to the client', () => {
  it.each([
    [
      'response_type token',
      { response_type: 'token' },
      'unsupported_response_type',
    ],
    ['no code_challenge', { code_challenge: undefined }, 'invalid_request'],
    [
      'the plain PKCE method',
      { code_challenge_method: 'plain' },
      'invalid_request',
    ],
    ['an unknown permission', { scope: 'read admin' }, 'invalid_scope'],
    [
      'an unknown resource',
      { resource: 'https://wire.test/other' },
      'invalid_target',
    ],
  ])(
    'redirects %s with its error, state and iss',
    async (_name, change, error) => {
      const res = await fx.client.authorize(authorizeQuery(challenge, change));
      expect(res.statusCode).toBe(302);
      expect(String(res.headers.location)).toMatch(
        /^https:\/\/client\.example\/callback\?/,
      );
      const params = locationParams(res);
      expect(params.get('error')).toBe(error);
      expect(params.get('state')).toBe('st-1');
      expect(params.get('iss')).toBe(ISSUER);
      expect(params.get('code')).toBeNull();
      expect(fx.as.pending.size).toBe(0);
    },
  );

  it('accepts a loopback redirect on any port (key-less Claude Code)', async () => {
    const res = await fx.client.authorize(
      authorizeQuery(challenge, {
        redirect_uri: 'http://localhost:3118/callback',
        response_type: 'token',
      }),
    );
    expect(res.statusCode).toBe(302);
    expect(String(res.headers.location)).toMatch(
      /^http:\/\/localhost:3118\/callback\?error=unsupported_response_type/,
    );
  });
});

describe('GET /oauth2/authorize: a valid request', () => {
  it('is held and the browser sent to the continue URL', async () => {
    const res = await fx.client.authorize(authorizeQuery(challenge));
    expect(res.statusCode).toBe(302);
    const location = String(res.headers.location);
    expect(location).toMatch(
      /^\/oauth2\/authorize\/continue\?request=[A-Za-z0-9_-]{22}$/,
    );
    expect(fx.as.pending.get(requestIdOf(location))).toEqual({
      clientId: TEST_CLIENT_ID,
      clientName: 'Test client',
      redirectUri: REDIRECT_URI,
      state: 'st-1',
      codeChallenge: challenge,
      resource: 'mcp',
      maxPermission: 'destructive',
    });
  });

  it.each([
    ['no scope: every level', undefined, 'destructive'],
    ['read only', 'read', 'read'],
    ['write and offline_access', 'offline_access write', 'write'],
    ['offline_access alone: every level', 'offline_access', 'destructive'],
  ])('takes %s', async (_name, scope, max) => {
    const res = await fx.client.authorize(
      authorizeQuery(challenge, { scope, state: undefined }),
    );
    expect(fx.as.pending.get(requestIdOf(res.headers.location))).toMatchObject({
      maxPermission: max,
      state: undefined,
    });
  });
});

describe('GET /oauth2/authorize/continue', () => {
  const start = async () => {
    const res = await fx.client.authorize(authorizeQuery(challenge));
    return String(res.headers.location);
  };

  it('answers an unknown request id with a 400 page: start again', async () => {
    for (const url of [
      '/oauth2/authorize/continue?request=nope',
      '/oauth2/authorize/continue',
    ]) {
      const res = await fx.client.continueTo(url);
      expect(res.statusCode).toBe(400);
      expect(res.body).toContain('Start again from your app');
    }
  });

  it('shows the sign-in page without a session, returning here', async () => {
    const location = await start();
    const res = await fx.client.continueTo(location, {});
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('Sign in to continue');
    expect(res.body).toContain(
      `/auth/login?returnTo=${encodeURIComponent(location)}`,
    );
    expect(res.headers['x-frame-options']).toBe('DENY');
  });

  it('shows the consent page to an insider, bound to them', async () => {
    const location = await start();
    const id = requestIdOf(location);
    const res = await fx.client.continueTo(location, sessionOf('scoped'));
    expect(res.statusCode).toBe(200);
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['content-security-policy']).toBe(
      "frame-ancestors 'none'",
    );
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.body).toContain('Connect Test client?');
    expect(res.body).toContain('client.example');
    expect(res.body).toContain(WIRE_EMAILS.scoped);
    expect(res.body).toContain(`${ISSUER}/mcp`);
    expect(res.body).toMatch(/value="write" checked/);
    expect(res.body).toContain('value="destructive"');
    expect(res.body).toContain(`name="request" value="${id}"`);
    expect(fx.as.pending.get(id)?.insider).toBe(WIRE_EMAILS.scoped);
  });
});

describe('while the authorization server is off', () => {
  it('answers every page with 404', async () => {
    const location = await fx.client
      .authorize(authorizeQuery(challenge))
      .then((r) => String(r.headers.location));
    disableAuthorizationServer(fx.mcp);
    for (const res of [
      await fx.client.authorize(authorizeQuery(challenge)),
      await fx.client.continueTo(location),
      await fx.client.consent({ request: 'x', decision: 'deny' }),
    ])
      expect(res.statusCode).toBe(404);
  });
});
