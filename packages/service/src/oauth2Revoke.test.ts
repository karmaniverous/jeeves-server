import { describe, expect, it } from 'vitest';

import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import { TEST_CLIENT_ID } from './testing/grantWire.js';
import { eventsOf, useOAuthWire } from './testing/oauth2Client.js';

const fx = useOAuthWire();

/** Expect the empty 200 RFC 7009 answers with. */
function expectOk(res: {
  statusCode: number;
  headers: Record<string, unknown>;
  body: string;
}): void {
  expect(res.statusCode).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  expect(res.body).toBe('');
}

describe('POST /oauth2/revoke', () => {
  it.each([
    ['the access token, with client_id', 'access_token', true],
    ['the refresh token, with client_id', 'refresh_token', true],
    ['the access token, without client_id', 'access_token', false],
    ['the refresh token, without client_id', 'refresh_token', false],
  ] as const)(
    'ends the whole grant with %s',
    {
      meta: {
        harm: 'access',
        catches: 'An app that signs itself out leaves working tokens behind.',
      },
    },
    async (_name, which, withClient) => {
      const tokens = await fx.client.connect();
      const res = await fx.client.revoke({
        token: tokens[which],
        ...(withClient ? { client_id: TEST_CLIENT_ID } : {}),
      });
      expectOk(res);
      expect(fx.as.store.list()).toEqual([]);
      expect(fx.as.tokens.lookup(tokens.access_token)).toBeUndefined();
      expect(await eventsOf(fx.mcp, 'grant_revoked')).toEqual([
        expect.objectContaining({
          actor: WIRE_EMAILS.admin,
          clientId: TEST_CLIENT_ID,
          reason: 'client',
        }),
      ]);
    },
  );
});
