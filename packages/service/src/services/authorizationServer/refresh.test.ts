import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const appendEvent = vi.hoisted(() => vi.fn());
vi.mock('../eventQueue.js', () => ({ appendEvent }));

const { activeFixture, GRANT_INSIDER, grantConfig, grantInsider } =
  await import('../../testing/authorizationServerFixture.js');
const { createGrant, revokeGrant } = await import('./grants.js');
const { refreshGrant } = await import('./refresh.js');

type Active = Awaited<ReturnType<typeof activeFixture>>;

const T0 = Date.parse('2026-12-07T12:00:00.000Z');
const CLIENT = 'https://claude.ai/oauth/claude-client.json';

let dir: string;
let as: Active;
const config = () => grantConfig(as.settings.grantDir);

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'refresh-'));
  as = await activeFixture(path.join(dir, 'grants'));
  appendEvent.mockClear();
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const connect = (permission: 'read' | 'write' | 'destructive' = 'write') =>
  createGrant(
    as,
    {
      insider: 'Ann@Example.com',
      clientId: CLIENT,
      clientName: 'Claude',
      resource: 'mcp',
      permission,
    },
    T0,
  );

describe('refreshGrant', () => {
  it(
    'refuses a grant idle for grantIdleDays, without revoking it',
    {
      meta: {
        harm: 'access',
        catches:
          'An app that has not been used for longer than allowed can still get new tokens.',
      },
    },
    async () => {
      const { grant, tokens } = await connect();
      const expiry = T0 + 30 * 86_400_000;
      expect(
        await refreshGrant(as, config(), tokens.refreshToken, expiry),
      ).toEqual({ ok: false, error: 'invalid_grant' });
      expect(as.store.get(grant.id)).toBeDefined();
      expect(
        (await refreshGrant(as, config(), tokens.refreshToken, expiry - 1)).ok,
      ).toBe(true);
    },
  );

  it.each([
    [
      'its insider is gone',
      () => grantConfig(as.settings.grantDir, { resolvedInsiders: [] }),
    ],
    [
      'the server-wide cut-off is after its token',
      () =>
        grantConfig(as.settings.grantDir, {
          sessionsValidFrom: new Date(T0 + 1).toISOString(),
        }),
    ],
    [
      "the insider's cut-off is after its token",
      () =>
        grantConfig(as.settings.grantDir, {
          resolvedInsiders: [
            grantInsider({ sessionsValidFrom: new Date(T0 + 1).toISOString() }),
          ],
        }),
    ],
  ])(
    'refuses a refresh when %s',
    {
      meta: {
        harm: 'access',
        catches:
          'An app gets new tokens although its person was removed or their sessions were revoked.',
      },
    },
    async (_name, configNow) => {
      const { tokens } = await connect();
      expect(
        await refreshGrant(as, configNow(), tokens.refreshToken, T0 + 1000),
      ).toEqual({ ok: false, error: 'invalid_grant' });
    },
  );

  it(
    'refuses a refresh that waited for the lock while the grant was revoked',
    {
      meta: {
        harm: 'access',
        catches:
          'A refresh that crosses a revocation brings the connection back.',
      },
    },
    async () => {
      const { grant, tokens } = await connect();
      const [, refreshed] = await Promise.all([
        revokeGrant(as, grant.id, 'insider', GRANT_INSIDER),
        refreshGrant(as, config(), tokens.refreshToken, T0),
      ]);
      expect(refreshed).toEqual({ ok: false, error: 'invalid_grant' });
    },
  );
});
