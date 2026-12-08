// @vitest-environment node
/**
 * Session revocation ends grants, through the real app (spec 3.19 §5.4): revoking the insider's own sessions deletes their grants and no one else's; revoking every insider's deletes every grant. Each is logged as `grant_revoked` (`sessions`, the revoking insider as actor), and the grants' tokens are refused at once.
 */

import { describe, expect, it } from 'vitest';

import { resolveBearerIdentity } from './auth/bearer.js';
import { getConfig } from './config/index.js';
import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  grantFor,
  TEST_CLIENT_ID,
} from './testing/grantWire.js';
import {
  eventsOf,
  REDIRECT_URI,
  sessionOf,
  useOAuthWire,
} from './testing/oauth2Client.js';

const fx = useOAuthWire();

/** Revoke sessions as the admin, a minute after the grants were made. */
const revoke = (body: object) =>
  fx.mcp.wire.app.inject({
    method: 'POST',
    url: '/api/revoke-sessions',
    headers: sessionOf('admin'),
    payload: body,
  });

describe('revoking sessions', () => {
  it("ends the insider's own grants, and no one else's", async () => {
    const mine = await grantFor(fx.as, 'write', WIRE_EMAILS.admin);
    const theirs = await grantFor(fx.as, 'read', WIRE_EMAILS.scoped);
    expect((await revoke({ target: 'self' })).statusCode).toBe(200);
    expect(fx.as.store.list().map((g) => g.id)).toEqual([theirs.grant.id]);
    expect(
      resolveBearerIdentity(getConfig(), mine.tokens.accessToken, 'mcp'),
    ).toBeUndefined();
    expect(await eventsOf(fx.mcp, 'grant_revoked')).toEqual([
      expect.objectContaining({
        actor: WIRE_EMAILS.admin,
        grantId: mine.grant.id,
        reason: 'sessions',
      }),
    ]);
  });

  it("ends every insider's grants for the server-wide cut-off", async () => {
    await grantFor(fx.as, 'write', WIRE_EMAILS.admin);
    await grantFor(fx.as, 'read', WIRE_EMAILS.scoped);
    const res = await revoke({ target: 'all', confirmHost: 'wire.test' });
    expect(res.statusCode).toBe(200);
    expect(fx.as.store.list()).toEqual([]);
    const ended = await eventsOf(fx.mcp, 'grant_revoked');
    expect(ended).toHaveLength(2);
    for (const event of ended)
      expect(event).toMatchObject({
        actor: WIRE_EMAILS.admin,
        reason: 'sessions',
      });
  });

  it('leaves a code issued before the cut-off unable to become a grant', async () => {
    const { code, verifier } = await fx.client.codeFor();
    expect((await revoke({ target: 'self' })).statusCode).toBe(200);
    const res = await fx.client.token({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      client_id: TEST_CLIENT_ID,
      code_verifier: verifier,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'invalid_grant' });
    expect(fx.as.store.list()).toEqual([]);
  });

  it('works as before while the authorization server is off', async () => {
    await grantFor(fx.as, 'write', WIRE_EMAILS.admin);
    disableAuthorizationServer(fx.mcp);
    expect((await revoke({ target: 'self' })).statusCode).toBe(200);
  });
});
