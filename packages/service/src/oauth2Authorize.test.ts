import { describe, expect, it } from 'vitest';

import { TEST_CLIENT_ID } from './testing/grantWire.js';
import {
  authorizeQuery,
  eventsOf,
  pkcePair,
  useOAuthWire,
} from './testing/oauth2Client.js';

const fx = useOAuthWire();
const { challenge } = pkcePair();

/** The admin's events of a kind, read through the API. */
const events = (kind: string) => eventsOf(fx.mcp, kind);

describe('GET /oauth2/authorize: before any redirect', () => {
  it(
    'refuses an unlisted client by name without fetching, logging notAllowed',
    {
      meta: {
        harm: 'access',
        catches: 'An app that is not on the list can ask people for access.',
      },
    },
    async () => {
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
    },
  );

  it.each([
    ['not registered', 'https://client.example/other'],
    ['not a URL', 'nope'],
    ['missing', undefined],
  ])(
    'refuses a redirect_uri %s with a page, never a redirect (redirect)',
    {
      meta: {
        harm: 'access',
        catches:
          'The answer of a sign-in is sent to an address the app never registered.',
      },
    },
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
});
