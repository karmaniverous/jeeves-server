// @vitest-environment node
/**
 * Session revocation ends grants, through the real app (spec 3.19 §5.4): revoking the insider's own sessions deletes their grants and no one else's; revoking every insider's deletes every grant. Each is logged as `grant_revoked` (`sessions`, the revoking insider as actor), and the grants' tokens are refused at once.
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

import { resolveBearerIdentity } from './auth/bearer.js';
import { getConfig } from './config/index.js';
import type { ActiveAuthorizationServer } from './services/authorizationServer/runtime.js';
import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import { disableAuthorizationServer, grantFor } from './testing/grantWire.js';
import { type McpWire, startMcpWire } from './testing/mcpWire.js';
import { enableOAuth, eventsOf, sessionOf } from './testing/oauth2Client.js';

let mcp: McpWire;
let as: ActiveAuthorizationServer;

beforeAll(async () => {
  mcp = await startMcpWire();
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

/** Revoke sessions as the admin, a minute after the grants were made. */
const revoke = (body: object) =>
  mcp.wire.app.inject({
    method: 'POST',
    url: '/api/revoke-sessions',
    headers: sessionOf('admin'),
    payload: body,
  });

describe('revoking sessions', () => {
  it("ends the insider's own grants, and no one else's", async () => {
    const mine = await grantFor(as, 'write', WIRE_EMAILS.admin);
    const theirs = await grantFor(as, 'read', WIRE_EMAILS.scoped);
    expect((await revoke({ target: 'self' })).statusCode).toBe(200);
    expect(as.store.list().map((g) => g.id)).toEqual([theirs.grant.id]);
    expect(
      resolveBearerIdentity(getConfig(), mine.tokens.accessToken, 'mcp'),
    ).toBeUndefined();
    expect(await eventsOf(mcp, 'grant_revoked')).toEqual([
      expect.objectContaining({
        actor: WIRE_EMAILS.admin,
        grantId: mine.grant.id,
        reason: 'sessions',
      }),
    ]);
  });

  it("ends every insider's grants for the server-wide cut-off", async () => {
    await grantFor(as, 'write', WIRE_EMAILS.admin);
    await grantFor(as, 'read', WIRE_EMAILS.scoped);
    const res = await revoke({ target: 'all', confirmHost: 'wire.test' });
    expect(res.statusCode).toBe(200);
    expect(as.store.list()).toEqual([]);
    const ended = await eventsOf(mcp, 'grant_revoked');
    expect(ended).toHaveLength(2);
    for (const event of ended)
      expect(event).toMatchObject({
        actor: WIRE_EMAILS.admin,
        reason: 'sessions',
      });
  });

  it('works as before while the authorization server is off', async () => {
    await grantFor(as, 'write', WIRE_EMAILS.admin);
    disableAuthorizationServer(mcp);
    expect((await revoke({ target: 'self' })).statusCode).toBe(200);
  });
});
