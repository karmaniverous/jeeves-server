// @vitest-environment node
/**
 * `POST /oauth2/revoke` through the real app (RFC 7009; spec 3.19 §6.5; Decisions 142, 156): either token ends the whole grant (`grant_revoked`, reason `client`), with or without `client_id`; another client's `client_id`, an unknown token and one already ended answer 200 and end nothing; a missing `token` or a body that isn't a form is `invalid_request`.
 */

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';

import type { ActiveAuthorizationServer } from './services/authorizationServer/runtime.js';
import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  TEST_CLIENT_ID,
} from './testing/grantWire.js';
import { type McpWire, startMcpWire } from './testing/mcpWire.js';
import {
  enableOAuth,
  eventsOf,
  type OAuthClient,
  oauthClient,
} from './testing/oauth2Client.js';

let mcp: McpWire;
let as: ActiveAuthorizationServer;
let client: OAuthClient;

beforeAll(async () => {
  mcp = await startMcpWire();
  client = oauthClient(mcp);
});

beforeEach(async () => {
  mcp.wire.reset();
  mcp.apply();
  as = await enableOAuth(mcp);
});

afterEach(() => {
  disableAuthorizationServer(mcp);
});

afterAll(async () => {
  await mcp.wire.close();
});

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
    async (_name, which, withClient) => {
      const tokens = await client.connect();
      const res = await client.revoke({
        token: tokens[which],
        ...(withClient ? { client_id: TEST_CLIENT_ID } : {}),
      });
      expectOk(res);
      expect(as.store.list()).toEqual([]);
      expect(as.tokens.lookup(tokens.access_token)).toBeUndefined();
      expect(await eventsOf(mcp, 'grant_revoked')).toEqual([
        expect.objectContaining({
          actor: WIRE_EMAILS.admin,
          clientId: TEST_CLIENT_ID,
          reason: 'client',
        }),
      ]);
    },
  );

  it('ends the grant with its previous refresh token too', async () => {
    const first = await client.connect();
    await client.token({
      grant_type: 'refresh_token',
      refresh_token: first.refresh_token,
      client_id: TEST_CLIENT_ID,
    });
    expectOk(await client.revoke({ token: first.refresh_token }));
    expect(as.store.list()).toEqual([]);
  });

  it('ends nothing for another client (Decision 156)', async () => {
    const tokens = await client.connect();
    expectOk(
      await client.revoke({
        token: tokens.refresh_token,
        client_id: 'https://other.example/c.json',
      }),
    );
    expect(as.store.list()).toHaveLength(1);
    expect(await eventsOf(mcp, 'grant_revoked')).toEqual([]);
  });

  it('answers 200 for an unknown token and one already ended', async () => {
    const tokens = await client.connect();
    expectOk(await client.revoke({ token: 'nope' }));
    expectOk(await client.revoke({ token: tokens.access_token }));
    expectOk(await client.revoke({ token: tokens.access_token }));
    expectOk(await client.revoke({ token: tokens.refresh_token }));
    expect(await eventsOf(mcp, 'grant_revoked')).toHaveLength(1);
  });

  it('ends nothing with an expired access token', async () => {
    const tokens = await client.connect();
    const record = as.tokens.lookup(tokens.access_token)!;
    record.expiresAt = Date.now() - 1;
    expectOk(await client.revoke({ token: tokens.access_token }));
    expect(as.store.list()).toHaveLength(1);
  });

  it('is invalid_request without a token or a form body', async () => {
    const missing = await client.revoke({ client_id: TEST_CLIENT_ID });
    expect(missing.statusCode).toBe(400);
    expect(missing.json()).toMatchObject({ error: 'invalid_request' });
    const json = await mcp.wire.app.inject({
      method: 'POST',
      url: '/oauth2/revoke',
      headers: { 'content-type': 'application/json' },
      payload: '{"token":"x"}',
    });
    expect(json.statusCode).toBe(400);
    expect(json.json()).toMatchObject({ error: 'invalid_request' });
  });

  it('answers 404 while the authorization server is off', async () => {
    disableAuthorizationServer(mcp);
    expect((await client.revoke({ token: 'x' })).statusCode).toBe(404);
  });
});
