// @vitest-environment node
/**
 * The consent `POST` through the real app (spec 3.19 §5.1 points 4-5, §6.5): accepted only from the public origin, by the insider the page was shown to, for a request still pending, with a level no higher than asked; anything else is a 403 page and leaves the request pending. Deny answers `access_denied`; Allow a code; either consumes the request, so it is answered once. Every answer carries `state` and `iss`.
 */

import { describe, expect, it } from 'vitest';

import { tokenHash } from './services/authorizationServer/tokens.js';
import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import { TEST_CLIENT_ID } from './testing/grantWire.js';
import {
  authorizeQuery,
  enableOAuth,
  FORM_HEADERS,
  ISSUER,
  locationParams,
  pkcePair,
  REDIRECT_URI,
  sessionOf,
  useOAuthWire,
} from './testing/oauth2Client.js';

const fx = useOAuthWire();
const { challenge } = pkcePair();

/**
 * A request shown to an insider on the consent page.
 *
 * @param scope - The `scope` asked for.
 * @returns Its id.
 */
async function shown(
  scope = 'read write destructive',
  role: keyof typeof WIRE_EMAILS = 'admin',
): Promise<string> {
  const res = await fx.client.authorize(authorizeQuery(challenge, { scope }));
  const location = String(res.headers.location);
  await fx.client.continueTo(location, sessionOf(role));
  return new URL(location, ISSUER).searchParams.get('request')!;
}

const admin = { ...sessionOf('admin'), origin: ISSUER };

describe('the consent POST is refused (403, the request kept)', () => {
  it.each([
    [
      'from another origin',
      { ...sessionOf('admin'), origin: 'https://evil.example' },
    ],
    ['without an Origin', sessionOf('admin')],
    [
      'from the public origin with a path',
      { ...sessionOf('admin'), origin: `${ISSUER}/` },
    ],
    ['without a session', { origin: ISSUER }],
    ['from another insider', { ...sessionOf('scoped'), origin: ISSUER }],
  ])('%s', async (_name, headers) => {
    const id = await shown();
    const res = await fx.client.consent(
      { request: id, decision: 'allow', permission: 'read' },
      headers,
    );
    expect(res.statusCode).toBe(403);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.headers.location).toBeUndefined();
    expect(fx.as.pending.get(id)).toBeDefined();
  });

  it('for a request never shown on the consent page', async () => {
    const res = await fx.client.authorize(authorizeQuery(challenge));
    const id = new URL(String(res.headers.location), ISSUER).searchParams.get(
      'request',
    )!;
    expect(
      (await fx.client.consent({ request: id, decision: 'deny' }, admin))
        .statusCode,
    ).toBe(403);
  });

  it.each([
    ['an unknown request id', () => ({ request: 'nope', decision: 'deny' })],
    ['no request id', () => ({ decision: 'deny' })],
    ['no decision', (id: string) => ({ request: id, permission: 'read' })],
    [
      'another decision',
      (id: string) => ({ request: id, decision: 'maybe', permission: 'read' }),
    ],
    [
      'Allow without a level',
      (id: string) => ({ request: id, decision: 'allow' }),
    ],
    [
      'Allow with an unknown level',
      (id: string) => ({ request: id, decision: 'allow', permission: 'admin' }),
    ],
  ])('for %s', async (_name, fields) => {
    const id = await shown();
    const res = await fx.client.consent(fields(id), admin);
    expect(res.statusCode).toBe(403);
    expect(fx.as.pending.get(id)).toBeDefined();
  });

  it('for a level above the one asked for', async () => {
    const id = await shown('read');
    const res = await fx.client.consent(
      { request: id, decision: 'allow', permission: 'write' },
      admin,
    );
    expect(res.statusCode).toBe(403);
    expect(fx.as.pending.get(id)).toBeDefined();
  });

  it('for a body that is not a form', async () => {
    const id = await shown();
    const res = await fx.mcp.wire.app.inject({
      method: 'POST',
      url: '/oauth2/authorize/continue',
      headers: { ...admin, 'content-type': 'application/json' },
      payload: JSON.stringify({ request: id, decision: 'deny' }),
    });
    expect(res.statusCode).toBe(403);
  });
});

describe('the consent POST is answered once', () => {
  it('Deny goes back with access_denied, state and iss', async () => {
    const id = await shown();
    const res = await fx.client.consent(
      { request: id, decision: 'deny' },
      admin,
    );
    expect(res.statusCode).toBe(302);
    expect(String(res.headers.location)).toMatch(
      /^https:\/\/client\.example\/callback\?/,
    );
    const params = locationParams(res);
    expect(params.get('error')).toBe('access_denied');
    expect(params.get('state')).toBe('st-1');
    expect(params.get('iss')).toBe(ISSUER);
    expect(params.get('code')).toBeNull();
    expect(fx.as.pending.get(id)).toBeUndefined();
  });

  it('Allow goes back with a code bound to the consent, state and iss', async () => {
    const id = await shown();
    const res = await fx.client.consent(
      { request: id, decision: 'allow', permission: 'read' },
      admin,
    );
    expect(res.statusCode).toBe(302);
    expect(res.headers['cache-control']).toBe('no-store');
    const params = locationParams(res);
    const code = params.get('code')!;
    expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(params.get('state')).toBe('st-1');
    expect(params.get('iss')).toBe(ISSUER);
    expect(fx.as.codes.redeem(code, Date.now())).toEqual({
      status: 'fresh',
      binding: {
        clientId: TEST_CLIENT_ID,
        clientName: 'Test client',
        redirectUri: REDIRECT_URI,
        codeChallenge: challenge,
        resource: 'mcp',
        permission: 'read',
        insider: WIRE_EMAILS.admin,
        offlineAccess: false,
      },
    });
    // Only the hash is kept.
    expect(JSON.stringify(fx.as.codes)).not.toContain(code);
    expect(tokenHash(code)).not.toBe(code);
  });

  it('a second answer to the same request is refused', async () => {
    const id = await shown();
    await fx.client.consent({ request: id, decision: 'deny' }, admin);
    const again = await fx.client.consent(
      { request: id, decision: 'allow', permission: 'read' },
      admin,
    );
    expect(again.statusCode).toBe(403);
  });

  it('a request without state goes back without one', async () => {
    const res = await fx.client.authorize(
      authorizeQuery(challenge, { state: undefined }),
    );
    const location = String(res.headers.location);
    await fx.client.continueTo(location);
    const id = new URL(location, ISSUER).searchParams.get('request')!;
    const answer = await fx.client.consent(
      { request: id, decision: 'deny' },
      admin,
    );
    expect(locationParams(answer).has('state')).toBe(false);
  });

  it('keeps a query the redirect URI registered', async () => {
    await enableOAuth(fx.mcp, {
      clients: {
        static: [
          {
            clientId: TEST_CLIENT_ID,
            name: 'Test client',
            redirectUris: [`${REDIRECT_URI}?tenant=a`],
          },
        ],
      },
    });
    const res = await fx.client.authorize(
      authorizeQuery(challenge, { redirect_uri: `${REDIRECT_URI}?tenant=a` }),
    );
    const location = String(res.headers.location);
    await fx.client.continueTo(location);
    const id = new URL(location, ISSUER).searchParams.get('request')!;
    const answer = await fx.client.consent(
      { request: id, decision: 'deny' },
      admin,
    );
    expect(locationParams(answer).get('tenant')).toBe('a');
    expect(locationParams(answer).get('error')).toBe('access_denied');
  });

  it('accepts a form with a charset parameter', async () => {
    const id = await shown();
    const res = await fx.mcp.wire.app.inject({
      method: 'POST',
      url: '/oauth2/authorize/continue',
      headers: {
        ...admin,
        'content-type': `${FORM_HEADERS['content-type']}; charset=UTF-8`,
      },
      payload: new URLSearchParams({
        request: id,
        decision: 'deny',
      }).toString(),
    });
    expect(res.statusCode).toBe(302);
  });
});
