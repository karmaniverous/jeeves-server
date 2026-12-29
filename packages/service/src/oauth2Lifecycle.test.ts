import { INITIALIZE, rpcTo } from '@karmaniverous/jeeves/mcp/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getConfig } from './config/index.js';
import { REFRESH_GRACE_MS } from './services/authorizationServer/rotations.js';
import {
  activeAuthorizationServer,
  startAuthorizationServer,
} from './services/authorizationServer/runtime.js';
import { TEST_CLIENT_ID } from './testing/grantWire.js';
import {
  eventsOf,
  MCP_RESOURCE,
  useOAuthWire,
} from './testing/oauth2Client.js';

const fx = useOAuthWire();

afterEach(() => {
  vi.useRealTimers();
});

/** A token reply. */
interface Tokens {
  access_token: string;
  refresh_token: string;
  scope: string;
}

/** Refresh with a token; the reply's status and body. */
async function refresh(token: string) {
  const res = await fx.client.token({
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
    await rpcTo(fx.mcp.wire.app, 'initialize', INITIALIZE, {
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
  it(
    'answers the same pair to the previous token inside the grace',
    {
      meta: {
        harm: 'outage',
        catches:
          'An app that repeats a refresh after a lost reply is disconnected.',
      },
    },
    async () => {
      const first = await fx.client.connect();
      const next = await refresh(first.refresh_token);
      later(REFRESH_GRACE_MS - 1000);
      const retry = await refresh(first.refresh_token);
      expect(retry).toEqual(next);
    },
  );

  it(
    'rotates again after a restart inside the grace; the newer token is then refused',
    {
      meta: {
        harm: 'outage',
        catches:
          'A server restart in the middle of a refresh disconnects the app.',
      },
    },
    async () => {
      const first = await fx.client.connect();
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
    },
  );

  it(
    'is a replay after the grace: the grant ends',
    {
      meta: {
        harm: 'access',
        catches:
          'A refresh token that was already used, a sign of theft, leaves the connection alive.',
      },
    },
    async () => {
      const first = await fx.client.connect();
      const next = await refresh(first.refresh_token);
      later(REFRESH_GRACE_MS);
      expect((await refresh(first.refresh_token)).body).toMatchObject({
        error: 'invalid_grant',
      });
      expect(running().store.list()).toEqual([]);
      expect(await admits(next.body.access_token!)).toBe(false);
      expect((await refresh(next.body.refresh_token!)).status).toBe(400);
      expect(await eventsOf(fx.mcp, 'grant_reused')).toHaveLength(1);
      expect((await eventsOf(fx.mcp, 'grant_revoked'))[0]).toMatchObject({
        reason: 'reused',
      });
    },
  );
});
