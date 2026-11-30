/**
 * `revokeSessions` through the real app (Decision 36; next-sessions.md): a revoked session is refused, the clicking browser stays signed in with a fresh cookie, the MCP keys are rotated in the same write, `all` needs `confirmHost` and an unscoped session, only a browser session may call it, a failed write logs nothing, and the events land in the event log.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import {
  computeInsiderKey,
  computePathKey,
} from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { getConfig } from './config/index.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from './test/wire/wireFixture.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';
import { withConfigLock } from './util/configPersist.js';

let mcp: McpWire;

beforeAll(async () => {
  mcp = await startMcpWire();
});

afterAll(async () => {
  await mcp.wire.close();
});

beforeEach(() => {
  mcp.wire.reset();
  mcp.apply();
});

type Role = keyof typeof WIRE_EMAILS;

/** A session cookie header issued a minute ago (before any revocation). */
const oldSession = (role: Role) => ({
  cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS[role], WIRE_SESSION_SECRET, undefined, Date.now() - 60_000)}`,
});

const bearer = (role: keyof typeof MCP_KEYS) => ({
  authorization: `Bearer ${MCP_KEYS[role]}`,
});

/** POST revokeSessions. */
const revoke = (headers: Record<string, string>, payload: object) =>
  mcp.wire.app.inject({
    method: 'POST',
    url: '/api/revoke-sessions',
    headers,
    payload,
  });

/** The status of `drives` with these headers (200 when the identity holds). */
const drivesStatus = async (headers: Record<string, string>) =>
  (await mcp.wire.app.inject({ method: 'GET', url: '/api/drives', headers }))
    .statusCode;

/** The fresh session cookie a reply sets, as a request header. */
function freshCookie(res: { headers: Record<string, unknown> }) {
  const header = String(res.headers['set-cookie']);
  expect(header).toMatch(/^jeeves_session=[^;]+;/);
  expect(header).toMatch(/HttpOnly/);
  return { cookie: header.split(';')[0] };
}

/** The config file as written. */
const configFile = () =>
  JSON.parse(fs.readFileSync(getConfig().configPath, 'utf8')) as {
    auth: Record<string, unknown>;
    insiders: Record<string, Record<string, unknown>>;
  };

/** The operation events in the event log, read through `listEvents`. */
async function events(headers: Record<string, string>) {
  const res = await mcp.wire.app.inject({
    method: 'GET',
    url: '/api/events?limit=100',
    headers,
  });
  expect(res.statusCode).toBe(200);
  return res
    .json<Record<string, unknown>[]>()
    .filter((e) =>
      ['insider_sessions_revoked', 'mcp_key_rotated'].includes(String(e.kind)),
    )
    .map((e) => {
      const rest = { ...e };
      delete rest.ts;
      return rest;
    });
}

describe('revokeSessions: just for me', () => {
  it("ends the caller's sessions and MCP key, and signs the browser back in", async () => {
    const before = configFile();
    const res = await revoke(oldSession('admin'), { target: 'self' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const { target, revokedAt } = res.json<{
      target: string;
      revokedAt: string;
    }>();
    expect(target).toBe('self');
    expect(Date.parse(revokedAt)).toBeGreaterThan(Date.now() - 10_000);

    // The cut-off and a new MCP seed, in the insider's entry only.
    const after = configFile();
    const admin = after.insiders[WIRE_EMAILS.admin];
    expect(admin.sessionsValidFrom).toBe(revokedAt);
    expect(admin.mcpKeyCreatedAt).toBe(revokedAt);
    expect(admin.mcpSeed).not.toBe(before.insiders[WIRE_EMAILS.admin].mcpSeed);
    expect(admin.seed).toBe(WIRE_SEEDS.admin);
    expect(after.insiders[WIRE_EMAILS.scoped]).toEqual(
      before.insiders[WIRE_EMAILS.scoped],
    );
    expect(after.auth.sessionsValidFrom).toBeUndefined();

    // Revoked: the old session and MCP key. Untouched: the other insider,
    // the caller's login-seed key and share links.
    expect(await drivesStatus(oldSession('admin'))).toBe(401);
    expect(await drivesStatus(bearer('admin'))).toBe(401);
    expect(await drivesStatus(oldSession('scoped'))).toBe(200);
    expect(await drivesStatus(bearer('scoped'))).toBe(200);
    const shareKey = computePathKey(
      WIRE_SEEDS.admin,
      `${mcp.wire.rootUrl}/public`,
    );
    expect(
      (
        await mcp.wire.app.inject({
          method: 'GET',
          url: `/api/path${mcp.wire.rootUrl}/public?k=${shareKey}`,
        })
      ).statusCode,
    ).toBe(200);

    // The browser that clicked stays signed in.
    const fresh = freshCookie(res);
    expect(await drivesStatus(fresh)).toBe(200);
    expect(await events(fresh)).toEqual([
      { kind: 'mcp_key_rotated', actor: WIRE_EMAILS.admin },
      {
        kind: 'insider_sessions_revoked',
        actor: WIRE_EMAILS.admin,
        target: 'self',
      },
    ]);
  });

  it("keeps the signed-in browser's Google picture on the fresh cookie", async () => {
    const picture = 'https://pictures.wire.test/admin.png';
    const res = await revoke(
      {
        cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET, picture, Date.now() - 60_000)}`,
      },
      { target: 'self' },
    );
    const status = await mcp.wire.app.inject({
      method: 'GET',
      url: '/api/auth/status',
      headers: freshCookie(res),
    });
    expect(status.json()).toMatchObject({ authenticated: true, picture });
  });

  it('a scoped insider may revoke their own sessions', async () => {
    const res = await revoke(oldSession('scoped'), { target: 'self' });
    expect(res.statusCode).toBe(200);
    expect(await drivesStatus(oldSession('scoped'))).toBe(401);
    expect(await drivesStatus(freshCookie(res))).toBe(200);
    expect(await drivesStatus(bearer('scoped'))).toBe(401);
    expect(await drivesStatus(oldSession('admin'))).toBe(200);
  });

  it('creates no MCP key for an insider without one', async () => {
    const config = configFile();
    delete config.insiders[WIRE_EMAILS.admin].mcpSeed;
    fs.writeFileSync(getConfig().configPath, JSON.stringify(config));
    mcp.wire.reset();
    const res = await revoke(oldSession('admin'), { target: 'self' });
    expect(res.statusCode).toBe(200);
    const admin = configFile().insiders[WIRE_EMAILS.admin];
    expect(admin.mcpSeed).toBeUndefined();
    expect(admin.mcpKeyCreatedAt).toBeUndefined();
    expect(await events(freshCookie(res))).toEqual([
      {
        kind: 'insider_sessions_revoked',
        actor: WIRE_EMAILS.admin,
        target: 'self',
      },
    ]);
  });

  it('ignores confirmHost', async () => {
    const res = await revoke(oldSession('admin'), {
      target: 'self',
      confirmHost: 'wrong.example',
    });
    expect(res.statusCode).toBe(200);
  });
});

describe('revokeSessions: all insiders', () => {
  it("ends every insider's sessions and rotates every existing MCP key", async () => {
    const before = configFile();
    const res = await revoke(oldSession('admin'), {
      target: 'all',
      confirmHost: ' WIRE.test ',
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const { revokedAt } = res.json<{ revokedAt: string }>();

    const after = configFile();
    expect(after.auth.sessionsValidFrom).toBe(revokedAt);
    expect(after.auth.sessionSecret).toBe(WIRE_SESSION_SECRET);
    for (const email of Object.values(WIRE_EMAILS)) {
      expect(after.insiders[email].mcpSeed).not.toBe(
        before.insiders[email].mcpSeed,
      );
      expect(after.insiders[email].sessionsValidFrom).toBeUndefined();
    }

    expect(await drivesStatus(oldSession('admin'))).toBe(401);
    expect(await drivesStatus(oldSession('scoped'))).toBe(401);
    expect(await drivesStatus(bearer('admin'))).toBe(401);
    expect(await drivesStatus(bearer('scoped'))).toBe(401);
    const fresh = freshCookie(res);
    expect(await drivesStatus(fresh)).toBe(200);
    // Machine keys are untouched.
    expect(
      await drivesStatus({}).then(() =>
        mcp.wire.app
          .inject({
            method: 'GET',
            url: `/api/drives?k=${computeInsiderKey(WIRE_SEEDS.primary)}`,
          })
          .then((r) => r.statusCode),
      ),
    ).toBe(200);

    const logged = await events(fresh);
    expect(logged).toContainEqual({
      kind: 'insider_sessions_revoked',
      actor: WIRE_EMAILS.admin,
      target: 'all',
    });
    expect(logged.filter((e) => e.kind === 'mcp_key_rotated')).toEqual(
      expect.arrayContaining([
        { kind: 'mcp_key_rotated', actor: WIRE_EMAILS.admin },
        {
          kind: 'mcp_key_rotated',
          actor: WIRE_EMAILS.admin,
          email: WIRE_EMAILS.scoped,
        },
        {
          kind: 'mcp_key_rotated',
          actor: WIRE_EMAILS.admin,
          email: WIRE_EMAILS.noSeed,
        },
      ]),
    );
    expect(logged).toHaveLength(4);
  });

  it.each([
    ['missing', undefined],
    ['wrong', 'other.test'],
    ['a port', 'wire.test:443'],
  ])('needs confirmHost (%s: 400, nothing written)', async (_name, host) => {
    const before = fs.readFileSync(getConfig().configPath, 'utf8');
    const res = await revoke(oldSession('admin'), {
      target: 'all',
      ...(host === undefined ? {} : { confirmHost: host }),
    });
    expect([res.statusCode, res.json<{ code: string }>().code]).toEqual([
      400,
      'SERVER_INVALID_REQUEST',
    ]);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(fs.readFileSync(getConfig().configPath, 'utf8')).toBe(before);
  });

  it('refuses a scoped insider (403, nothing written)', async () => {
    const before = fs.readFileSync(getConfig().configPath, 'utf8');
    const res = await revoke(oldSession('scoped'), {
      target: 'all',
      confirmHost: 'wire.test',
    });
    expect([res.statusCode, res.json<{ code: string }>().code]).toEqual([
      403,
      'SERVER_FORBIDDEN',
    ]);
    expect(fs.readFileSync(getConfig().configPath, 'utf8')).toBe(before);
  });
});

describe('revokeSessions: browser sessions only', () => {
  it.each([
    ['an MCP key', bearer('admin'), 403],
    [
      'a machine insider key',
      { 'x-k': computeInsiderKey(WIRE_SEEDS.primary) },
      403,
    ],
    // Not an identity on this entry (no `loginSeedKey`): no credential.
    ['a login-seed key', { 'x-k': computeInsiderKey(WIRE_SEEDS.admin) }, 401],
    ['no credential', {}, 401],
  ])('refuses %s', async (_name, cred, status) => {
    const { 'x-k': k, ...headers } = cred as Record<string, string>;
    const res = await mcp.wire.app.inject({
      method: 'POST',
      url: `/api/revoke-sessions${k ? `?k=${k}` : ''}`,
      headers,
      payload: { target: 'self' },
    });
    expect(res.statusCode).toBe(status);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('refuses a session issued before the cut-off', async () => {
    const res = await revoke(oldSession('admin'), { target: 'self' });
    expect(res.statusCode).toBe(200);
    expect(
      (await revoke(oldSession('admin'), { target: 'self' })).statusCode,
    ).toBe(401);
  });
});

describe('revokeSessions: a failed write', () => {
  it('answers 409 while another write holds the lock, and logs nothing', async () => {
    const res = await withConfigLock(() =>
      revoke(oldSession('admin'), { target: 'self' }),
    );
    expect([res.statusCode, res.json<{ code: string }>().code]).toEqual([
      409,
      'SERVER_CONFLICT',
    ]);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await drivesStatus(oldSession('admin'))).toBe(200);
    expect(await events(oldSession('admin'))).toEqual([]);
  });

  it('answers 500 when the file cannot be written as valid config, and logs nothing', async () => {
    const config = configFile();
    // The running config stays loaded; the file on disk no longer loads.
    (config as Record<string, unknown>).port = 'not a port';
    fs.writeFileSync(getConfig().configPath, JSON.stringify(config));
    const res = await revoke(oldSession('admin'), {
      target: 'all',
      confirmHost: 'wire.test',
    });
    expect(res.statusCode).toBe(500);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await events(oldSession('admin'))).toEqual([]);
  });
});
