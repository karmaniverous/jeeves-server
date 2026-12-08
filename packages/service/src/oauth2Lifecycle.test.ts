// @vitest-environment node
/**
 * The end-to-end proof of row S2a, part 2 (spec 3.19 §5.2, §5.4; Decisions 130, 142, 143, 154): over the real routes, a refresh rotates both tokens; the previous refresh token inside the 30-second grace gets the same pair; after a restart inside the grace it rotates again, and the newer token is then `invalid_grant` while the grant lives; after the grace it is a replay that ends the grant; revoking either token ends the grant; and the sweep deletes an idle grant.
 */

import { INITIALIZE, rpcTo } from '@karmaniverous/jeeves/mcp/testing';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { getConfig } from './config/index.js';
import { REFRESH_GRACE_MS } from './services/authorizationServer/rotations.js';
import {
  activeAuthorizationServer,
  startAuthorizationServer,
} from './services/authorizationServer/runtime.js';
import { sweepGrants } from './services/authorizationServer/sweep.js';
import {
  disableAuthorizationServer,
  TEST_CLIENT_ID,
} from './testing/grantWire.js';
import { type McpWire, startMcpWire } from './testing/mcpWire.js';
import {
  enableOAuth,
  eventsOf,
  MCP_RESOURCE,
  type OAuthClient,
  oauthClient,
} from './testing/oauth2Client.js';

let mcp: McpWire;
let client: OAuthClient;

beforeAll(async () => {
  mcp = await startMcpWire();
  client = oauthClient(mcp);
});

beforeEach(async () => {
  mcp.wire.reset();
  mcp.apply();
  await enableOAuth(mcp);
});

afterEach(() => {
  vi.useRealTimers();
  disableAuthorizationServer(mcp);
});

afterAll(async () => {
  await mcp.wire.close();
});

/** A token reply. */
interface Tokens {
  access_token: string;
  refresh_token: string;
  scope: string;
}

/** Refresh with a token; the reply's status and body. */
async function refresh(token: string) {
  const res = await client.token({
    grant_type: 'refresh_token',
    refresh_token: token,
    client_id: TEST_CLIENT_ID,
    resource: MCP_RESOURCE,
  });
  return { status: res.statusCode, body: res.json<Partial<Tokens>>() };
}

/** Whether `/mcp` admits an access token. */
const admits = async (token: string): Promise<boolean> =>
  (
    await rpcTo(mcp.wire.app, 'initialize', INITIALIZE, {
      headers: { authorization: `Bearer ${token}` },
    })
  ).statusCode === 200;

/** The running authorization server. */
const running = () => activeAuthorizationServer(getConfig())!;

/** Move the clock on (Date only). */
const later = (ms: number) => {
  vi.useFakeTimers({ now: Date.now() + ms, toFake: ['Date'] });
};

describe('refresh', () => {
  it('rotates both tokens, and the new access token works', async () => {
    const first = await client.connect();
    const next = await refresh(first.refresh_token);
    expect(next.status).toBe(200);
    expect(next.body.refresh_token).not.toBe(first.refresh_token);
    expect(next.body.access_token).not.toBe(first.access_token);
    expect(await admits(next.body.access_token!)).toBe(true);
  });

  it('answers the same pair to the previous token inside the grace', async () => {
    const first = await client.connect();
    const next = await refresh(first.refresh_token);
    later(REFRESH_GRACE_MS - 1000);
    const retry = await refresh(first.refresh_token);
    expect(retry).toEqual(next);
  });

  it('rotates again after a restart inside the grace; the newer token is then refused', async () => {
    const first = await client.connect();
    const lost = await refresh(first.refresh_token);
    // A restart: the store reloads from disk; tokens and rotations are gone.
    await startAuthorizationServer(getConfig());
    expect(await admits(lost.body.access_token!)).toBe(false);
    later(5000);
    const again = await refresh(first.refresh_token);
    expect(again.status).toBe(200);
    expect(again.body.refresh_token).not.toBe(lost.body.refresh_token);
    expect(await admits(again.body.access_token!)).toBe(true);
    expect((await refresh(lost.body.refresh_token!)).body).toMatchObject({
      error: 'invalid_grant',
    });
    // Not a replay: the grant lives.
    expect(running().store.list()).toHaveLength(1);
  });

  it('is a replay after the grace: the grant ends', async () => {
    const first = await client.connect();
    const next = await refresh(first.refresh_token);
    later(REFRESH_GRACE_MS);
    expect((await refresh(first.refresh_token)).body).toMatchObject({
      error: 'invalid_grant',
    });
    expect(running().store.list()).toEqual([]);
    expect(await admits(next.body.access_token!)).toBe(false);
    expect((await refresh(next.body.refresh_token!)).status).toBe(400);
    expect(await eventsOf(mcp, 'grant_reused')).toHaveLength(1);
    expect((await eventsOf(mcp, 'grant_revoked'))[0]).toMatchObject({
      reason: 'reused',
    });
  });
});

describe('revocation', () => {
  it.each(['access_token', 'refresh_token'] as const)(
    'with the %s ends the grant: no token works after',
    async (which) => {
      const tokens = await client.connect();
      expect(await admits(tokens.access_token)).toBe(true);
      const res = await client.revoke({
        token: tokens[which],
        client_id: TEST_CLIENT_ID,
      });
      expect(res.statusCode).toBe(200);
      expect(await admits(tokens.access_token)).toBe(false);
      expect((await refresh(tokens.refresh_token)).status).toBe(400);
    },
  );

  it('connecting again replaces the grant', async () => {
    const first = await client.connect();
    const second = await client.connect({ permission: 'read' });
    expect(await admits(first.access_token)).toBe(false);
    expect(await admits(second.access_token)).toBe(true);
    expect(running().store.list()).toHaveLength(1);
    expect((await eventsOf(mcp, 'grant_revoked'))[0]).toMatchObject({
      reason: 'replaced',
    });
  });
});

describe('the sweep', () => {
  it('deletes a grant idle for grantIdleDays; its tokens no longer work', async () => {
    const tokens = await client.connect();
    const as = running();
    const outcome = await sweepGrants(
      as,
      getConfig(),
      Date.now() + 30 * 86_400_000,
    );
    expect(outcome.grants).toBe(1);
    expect(as.store.list()).toEqual([]);
    expect((await refresh(tokens.refresh_token)).status).toBe(400);
    expect((await eventsOf(mcp, 'grant_revoked'))[0]).toMatchObject({
      reason: 'idle',
    });
  });
});
