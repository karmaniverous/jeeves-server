// @vitest-environment node
/**
 * The grant entries through the real app (spec 3.19 §8.1, Decision 144): `grants` lists the calling insider's grants that still count (not idle, not past a session cut-off), with when each expires, and nobody else's; `grantRevoke` ends one of them at once (its tokens refused, `grant_revoked` reason `insider`) and answers 404 for an unknown id, another insider's grant, or while the authorization server is off, when `grants` is `[]`. Browser sessions only; never cached.
 */

import fs from 'node:fs';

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
import { createSessionCookie } from './auth/session.js';
import { getConfig } from './config/index.js';
import { GRANT_NOT_FOUND_ERROR } from './routes/api/grants.js';
import type { ActiveAuthorizationServer } from './services/authorizationServer/runtime.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  enableAuthorizationServer,
  grantFor,
  patchConfig,
  TEST_CLIENT_ID,
} from './testing/grantWire.js';
import { bearer } from './testing/mcpClient.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;
let as: ActiveAuthorizationServer;

beforeAll(async () => {
  mcp = await startMcpWire();
});

beforeEach(async () => {
  mcp.wire.reset();
  mcp.apply();
  as = await enableAuthorizationServer(mcp, { grantIdleDays: 10 });
});

afterEach(() => {
  disableAuthorizationServer(mcp);
});

afterAll(async () => {
  await mcp.wire.close();
});

/** A browser session of a wire insider. */
const session = (email: string = WIRE_EMAILS.admin) => ({
  cookie: `jeeves_session=${createSessionCookie(email, WIRE_SESSION_SECRET)}`,
});

const list = (headers: Record<string, string> = session()) =>
  mcp.wire.app.inject({ method: 'GET', url: '/api/grants', headers });

const revoke = (id: string, headers: Record<string, string> = session()) =>
  mcp.wire.app.inject({ method: 'DELETE', url: `/api/grants/${id}`, headers });

/** A day, in milliseconds. */
const DAY = 86_400_000;

describe('grants', () => {
  it("lists the caller's grants with when each expires, never cached", async () => {
    // A day ago, by the clock the server reads: well inside grantIdleDays.
    const at = Date.now() - DAY;
    const { grant } = await grantFor(as, 'write', WIRE_EMAILS.admin, at);
    await grantFor(as, 'read', WIRE_EMAILS.scoped, at);
    const res = await list();
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toEqual([
      {
        id: grant.id,
        clientId: TEST_CLIENT_ID,
        clientName: 'Test client',
        resource: 'mcp',
        permission: 'write',
        createdAt: new Date(at).toISOString(),
        lastRefreshedAt: new Date(at).toISOString(),
        expiresAt: new Date(at + 10 * DAY).toISOString(),
      },
    ]);
  });

  it('leaves out a grant idle for grantIdleDays', async () => {
    await grantFor(as, 'write', WIRE_EMAILS.admin, Date.now() - 11 * DAY);
    const live = await grantFor(as, 'read', WIRE_EMAILS.scoped);
    expect(as.store.list()).toHaveLength(2);
    expect((await list()).json()).toEqual([]);
    expect(
      (await list(session(WIRE_EMAILS.scoped)))
        .json<{ id: string }[]>()
        .map(({ id }) => id),
    ).toEqual([live.grant.id]);
  });

  it('leaves out a grant past a session cut-off', async () => {
    await grantFor(as, 'write', WIRE_EMAILS.admin, Date.now() - 10_000);
    const config = JSON.parse(
      fs.readFileSync(getConfig().configPath, 'utf8'),
    ) as { auth: Record<string, unknown> };
    // After the grant, before the session that asks.
    patchConfig({
      auth: {
        ...config.auth,
        sessionsValidFrom: new Date(Date.now() - 5000).toISOString(),
      },
    });
    expect((await list()).json()).toEqual([]);
  });

  it('answers [] while the authorization server is off', async () => {
    await grantFor(as, 'write');
    disableAuthorizationServer(mcp);
    expect((await list()).json()).toEqual([]);
    as = await enableAuthorizationServer(mcp);
  });

  it.each([
    ['an MCP key', () => bearer(MCP_KEYS.admin), 403],
    ['no credential', () => ({}), 401],
  ])('refuses %s', async (_name, headers, status) => {
    expect((await list(headers())).statusCode).toBe(status);
  });
});

describe('grantRevoke', () => {
  it('ends the grant at once, its tokens with it', async () => {
    const { grant, tokens } = await grantFor(as, 'write');
    const res = await revoke(grant.id);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ id: grant.id });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(as.store.get(grant.id)).toBeUndefined();
    expect(
      resolveBearerIdentity(getConfig(), tokens.accessToken, 'mcp'),
    ).toBeUndefined();
    expect((await list()).json()).toEqual([]);
  });

  it("answers 404 for another insider's grant, leaving it", async () => {
    const { grant } = await grantFor(as, 'write', WIRE_EMAILS.scoped);
    const res = await revoke(grant.id);
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({
      code: 'SERVER_NOT_FOUND',
      message: GRANT_NOT_FOUND_ERROR,
    });
    expect(as.store.get(grant.id)).toBeDefined();
  });

  it.each([
    ['an unknown id', 'A'.repeat(22)],
    ['an id that is no grant id', 'not-a-grant'],
  ])('answers 404 for %s', async (_name, id) => {
    expect((await revoke(id)).statusCode).toBe(404);
  });

  it('answers 404 while the authorization server is off', async () => {
    const { grant } = await grantFor(as, 'write');
    disableAuthorizationServer(mcp);
    expect((await revoke(grant.id)).statusCode).toBe(404);
    as = await enableAuthorizationServer(mcp);
  });

  it('answers 404 for a grant revoked meanwhile', async () => {
    const { grant } = await grantFor(as, 'write');
    expect((await revoke(grant.id)).statusCode).toBe(200);
    expect((await revoke(grant.id)).statusCode).toBe(404);
  });

  it('refuses an MCP key, even its own insider', async () => {
    const { grant } = await grantFor(as, 'write');
    expect((await revoke(grant.id, bearer(MCP_KEYS.admin))).statusCode).toBe(
      403,
    );
    expect(as.store.get(grant.id)).toBeDefined();
  });
});
