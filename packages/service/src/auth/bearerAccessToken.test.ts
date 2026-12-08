// @vitest-environment node
/**
 * `resolveBearerIdentity` with a grant's access token (spec 3.19 §5.3; Decisions 127, 129, 130, 141): found by its SHA-256, for the resource asked for, not expired, its grant still there and not idle, its insider still there, issued after the server's and the insider's cut-offs; then a `grant` identity with the insider's scopes plus the MCP fence, the grant's resource, level and id. An MCP key still comes first, and nothing resolves while the authorization server is off.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { computeMcpKey } from '@karmaniverous/jeeves-server-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const appendEvent = vi.hoisted(() => vi.fn());
vi.mock('../services/eventQueue.js', () => ({ appendEvent }));

const { GRANT_INSIDER, grantConfig, grantInsider } =
  await import('../testing/authorizationServerFixture.js');
const { scopes } = await import('../testing/authFixture.js');
const { createGrant, revokeGrant } =
  await import('../services/authorizationServer/grants.js');
const runtime = await import('../services/authorizationServer/runtime.js');
const { tokenHash } = await import('../services/authorizationServer/tokens.js');
const { resolveBearerIdentity } = await import('./bearer.js');
const { mcpFence } = await import('./mcpFence.js');

const T0 = Date.parse('2026-12-07T12:00:00.000Z');
const SCOPED = scopes(['/r/ann/**']);

let dir: string;
let grantDir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bearer-token-'));
  grantDir = path.join(dir, 'grants');
});

afterEach(() => {
  runtime.stopAuthorizationServer();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** The config: the fixture insider, scoped, with an MCP seed. */
const configWith = (overrides: Parameters<typeof grantConfig>[1] = {}) =>
  grantConfig(grantDir, {
    resolvedInsiders: [
      grantInsider({ scopes: SCOPED, mcpSeed: 'ann-mcp-seed' }),
    ],
    ...overrides,
  });

/** Start the server and connect the insider at a level, at T0. */
async function connect(permission: 'read' | 'write' | 'destructive' = 'write') {
  const config = configWith();
  await runtime.startAuthorizationServer(config);
  const as = runtime.activeAuthorizationServer(config);
  if (!as) throw new Error('not active');
  const { grant, tokens } = await createGrant(
    as,
    {
      insider: GRANT_INSIDER,
      clientId: 'https://claude.ai/oauth/claude-client.json',
      clientName: 'Claude',
      resource: 'mcp',
      permission,
    },
    T0,
  );
  return { as, config, grant, token: tokens.accessToken };
}

describe('resolveBearerIdentity: access tokens', () => {
  it("resolves a live token to the grant's insider, resource, level and id", async () => {
    const { config, grant, token } = await connect('read');
    expect(resolveBearerIdentity(config, token, 'mcp', T0 + 1000)).toEqual({
      kind: 'grant',
      name: GRANT_INSIDER,
      email: GRANT_INSIDER,
      seed: 'ann-login-seed',
      scopes: [SCOPED, ...mcpFence(config)],
      resource: 'mcp',
      permission: 'read',
      grantId: grant.id,
    });
  });

  it("resolves on a public entry, for any resource ('any')", async () => {
    const { config, token } = await connect();
    expect(resolveBearerIdentity(config, token, 'any', T0)?.kind).toBe('grant');
  });

  it('resolves nothing on an entry of no resource', async () => {
    const { config, token } = await connect();
    expect(resolveBearerIdentity(config, token, undefined, T0)).toBeUndefined();
  });

  it('expires the token at its lifetime, not before', async () => {
    const { config, token } = await connect();
    const expiry = T0 + 3_600_000;
    expect(
      resolveBearerIdentity(config, token, 'mcp', expiry - 1),
    ).toBeDefined();
    expect(resolveBearerIdentity(config, token, 'mcp', expiry)).toBeUndefined();
  });

  it('refuses the token once its grant is revoked', async () => {
    const { as, config, grant, token } = await connect();
    await revokeGrant(as, grant.id, 'insider', GRANT_INSIDER);
    expect(resolveBearerIdentity(config, token, 'mcp', T0)).toBeUndefined();
  });

  it('refuses the token once its grant is gone from the store, its tokens still in the table', async () => {
    const { as, config, grant, token } = await connect();
    await as.store.remove(grant.id);
    expect(as.tokens.lookup(token)).toBeDefined();
    expect(resolveBearerIdentity(config, token, 'mcp', T0)).toBeUndefined();
  });

  it('refuses the token of an idle-expired grant', async () => {
    const { as, config, grant, token } = await connect();
    // A token issued later than the grant's last refresh: only the idle
    // check can refuse it.
    const late = as.tokens.issue(grant, 86_400 * 40, T0);
    const idle = T0 + 30 * 86_400_000;
    expect(resolveBearerIdentity(config, late, 'mcp', idle - 1)).toBeDefined();
    expect(resolveBearerIdentity(config, late, 'mcp', idle)).toBeUndefined();
    expect(token).not.toBe(late);
  });

  it.each([
    ['its insider is gone', () => configWith({ resolvedInsiders: [] })],
    [
      'its insider has no login seed',
      () => configWith({ resolvedInsiders: [grantInsider({ seed: '' })] }),
    ],
    [
      'it was issued before the server-wide cut-off',
      () => configWith({ sessionsValidFrom: new Date(T0 + 1).toISOString() }),
    ],
    [
      "it was issued before the insider's cut-off",
      () =>
        configWith({
          resolvedInsiders: [
            grantInsider({ sessionsValidFrom: new Date(T0 + 1).toISOString() }),
          ],
        }),
    ],
  ])('refuses the token when %s', async (_name, configNow) => {
    const { token } = await connect();
    expect(
      resolveBearerIdentity(configNow(), token, 'mcp', T0 + 1000),
    ).toBeUndefined();
  });

  it('admits a token issued at a cut-off', async () => {
    const { token } = await connect();
    const config = configWith({
      sessionsValidFrom: new Date(T0).toISOString(),
    });
    expect(resolveBearerIdentity(config, token, 'mcp', T0)).toBeDefined();
  });

  it.each([
    ['an unknown token', () => 'x'.repeat(43)],
    ['the SHA-256 of a token', (t: string) => tokenHash(t)],
    ['a refresh token', (_t: string, refresh: string) => refresh],
  ])('refuses %s', async (_name, pick) => {
    const config = configWith();
    await runtime.startAuthorizationServer(config);
    const as = runtime.activeAuthorizationServer(config);
    if (!as) throw new Error('not active');
    const { tokens } = await createGrant(
      as,
      {
        insider: GRANT_INSIDER,
        clientId: 'https://c.example/c.json',
        clientName: 'C',
        resource: 'mcp',
        permission: 'write',
      },
      T0,
    );
    expect(
      resolveBearerIdentity(
        config,
        pick(tokens.accessToken, tokens.refreshToken),
        'mcp',
        T0,
      ),
    ).toBeUndefined();
  });

  it('resolves no token while the running config has the server off', async () => {
    const { config, token } = await connect();
    const off = configWith({
      authorizationServer: {
        ...config.authorizationServer,
        enabled: false,
      } as NonNullable<typeof config.authorizationServer>,
    });
    expect(resolveBearerIdentity(off, token, 'mcp', T0)).toBeUndefined();
  });

  it('tries the MCP key first: an MCP key holds every level of mcp', async () => {
    const { config } = await connect('read');
    expect(
      resolveBearerIdentity(config, computeMcpKey('ann-mcp-seed'), 'mcp', T0),
    ).toMatchObject({
      kind: 'mcpKey',
      resource: 'mcp',
      permission: 'destructive',
    });
    expect(
      resolveBearerIdentity(
        config,
        computeMcpKey('ann-mcp-seed'),
        undefined,
        T0,
      )?.kind,
    ).toBe('mcpKey');
  });
});
