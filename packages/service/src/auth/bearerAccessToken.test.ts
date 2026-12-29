import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const appendEvent = vi.hoisted(() => vi.fn());
vi.mock('../services/eventQueue.js', () => ({ appendEvent }));

const { GRANT_INSIDER, grantConfig, grantInsider } =
  await import('../testing/authorizationServerFixture.js');
const { scopes } = await import('../testing/authFixture.js');
const { createGrant } =
  await import('../services/authorizationServer/grants.js');
const runtime = await import('../services/authorizationServer/runtime.js');
const { tokenHash } = await import('../services/authorizationServer/tokens.js');
const { resolveBearerIdentity } = await import('./bearer.js');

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
  it(
    'expires the token at its lifetime, not before',
    {
      meta: {
        harm: 'access',
        catches: 'An access token works after its lifetime.',
      },
    },
    async () => {
      const { config, token } = await connect();
      const expiry = T0 + 3_600_000;
      expect(
        resolveBearerIdentity(config, token, 'mcp', expiry - 1),
      ).toBeDefined();
      expect(
        resolveBearerIdentity(config, token, 'mcp', expiry),
      ).toBeUndefined();
    },
  );

  it(
    'refuses the token of an idle-expired grant',
    {
      meta: {
        harm: 'access',
        catches:
          'An app that has not been used for longer than allowed still gets in.',
      },
    },
    async () => {
      const { as, config, grant, token } = await connect();
      // A token issued later than the grant's last refresh: only the idle
      // check can refuse it.
      const late = as.tokens.issue(grant, 86_400 * 40, T0);
      const idle = T0 + 30 * 86_400_000;
      expect(
        resolveBearerIdentity(config, late, 'mcp', idle - 1),
      ).toBeDefined();
      expect(resolveBearerIdentity(config, late, 'mcp', idle)).toBeUndefined();
      expect(token).not.toBe(late);
    },
  );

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
  ])(
    'refuses the token when %s',
    {
      meta: {
        harm: 'access',
        catches:
          'An app gets in although its person was removed or their sessions were revoked.',
      },
    },
    async (_name, configNow) => {
      const { token } = await connect();
      expect(
        resolveBearerIdentity(configNow(), token, 'mcp', T0 + 1000),
      ).toBeUndefined();
    },
  );

  it.each([
    ['an unknown token', () => 'x'.repeat(43)],
    ['the SHA-256 of a token', (t: string) => tokenHash(t)],
    ['a refresh token', (_t: string, refresh: string) => refresh],
  ])(
    'refuses %s',
    {
      meta: {
        harm: 'access',
        catches:
          "A refresh token, or a token's hash read from the server's files, opens the server.",
      },
    },
    async (_name, pick) => {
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
    },
  );
});
