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

  it(
    'of another client is invalid_grant and rotates nothing',
    {
      meta: {
        harm: 'access',
        catches: 'A refresh token stolen from one app works in another.',
      },
    },
    async () => {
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
    },
  );
});
