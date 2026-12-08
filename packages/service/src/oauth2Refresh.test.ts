// @vitest-environment node
/**
 * Refresh at `POST /oauth2/token` through the real app (spec 3.19 §5.2, §6.5; Decision 141): a refresh token rotates its grant's tokens, keeping the level whatever `scope` it sends, its reply's `scope` the level and `offline_access` (as the code exchange's); `resource` may be omitted; a token of another client is `invalid_grant` and rotates nothing. Rotation, the grace, the restart case and replay end to end are in `oauth2Lifecycle.test.ts`.
 */

import { describe, expect, it } from 'vitest';

import { TEST_CLIENT_ID } from './testing/grantWire.js';
import {
  enableOAuth,
  MCP_RESOURCE,
  REDIRECT_URI,
  useOAuthWire,
} from './testing/oauth2Client.js';
import {
  oauthErrorOf as errorOf,
  oauthFailure as failed,
} from './testing/oauth2Replies.js';

const fx = useOAuthWire();

describe('the refresh token', () => {
  const refresh = (token: string, change: Record<string, string> = {}) =>
    fx.client.token({
      grant_type: 'refresh_token',
      refresh_token: token,
      client_id: TEST_CLIENT_ID,
      resource: MCP_RESOURCE,
      ...change,
    });

  it('rotates, keeping the level whatever scope it sends', async () => {
    const first = await fx.client.connect({ permission: 'read' });
    const res = await refresh(first.refresh_token, { scope: 'destructive' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const next = res.json<typeof first>();
    // A refresh token is offline access: the reply never narrows to less.
    expect(next.scope).toBe('read offline_access');
    expect(next.refresh_token).not.toBe(first.refresh_token);
    expect(next.access_token).not.toBe(first.access_token);
    expect(fx.as.store.list()[0].permission).toBe('read');
  });

  it('may omit resource', async () => {
    const first = await fx.client.connect();
    const res = await fx.client.token({
      grant_type: 'refresh_token',
      refresh_token: first.refresh_token,
      client_id: TEST_CLIENT_ID,
    });
    expect(res.statusCode).toBe(200);
  });

  it('of another client is invalid_grant and rotates nothing', async () => {
    await enableOAuth(fx.mcp, {
      clients: {
        static: [
          {
            clientId: TEST_CLIENT_ID,
            name: 'Test client',
            redirectUris: [REDIRECT_URI],
          },
          { clientId: 'other', name: 'Other', redirectUris: [REDIRECT_URI] },
        ],
      },
    });
    const first = await fx.client.connect();
    expect(
      errorOf(await refresh(first.refresh_token, { client_id: 'other' })),
    ).toEqual(failed('invalid_grant'));
    expect((await refresh(first.refresh_token)).statusCode).toBe(200);
  });
});
