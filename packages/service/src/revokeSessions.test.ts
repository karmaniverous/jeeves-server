import {
  computeInsiderKey,
  computePathKey,
} from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from './test/wire/wireFixture.js';
import { DENIED_EMAIL } from './testing/mcpWire.js';
import {
  bearer,
  configFile,
  freshCookie,
  oldSession,
  useRevokeWire,
} from './testing/revokeWire.js';

const { wire, revoke, drivesStatus, events } = useRevokeWire();

describe('revokeSessions: just for me', () => {
  it(
    "ends the caller's sessions and MCP key, and signs the browser back in",
    {
      meta: {
        harm: 'access',
        catches:
          '"Revoke all sessions" leaves the person\'s other browsers or MCP key working.',
      },
    },
    async () => {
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
      expect(admin.mcpSeed).not.toBe(
        before.insiders[WIRE_EMAILS.admin].mcpSeed,
      );
      expect(admin.seed).toBe(WIRE_SEEDS.admin);
      expect(after.insiders[WIRE_EMAILS.scoped]).toEqual(
        before.insiders[WIRE_EMAILS.scoped],
      );
      expect(after.auth.sessionsValidFrom).toBeUndefined();

      // Revoked: the old session and MCP key. Untouched: the other insider
      // and the caller's share links.
      expect(await drivesStatus(oldSession('admin'))).toBe(401);
      expect(await drivesStatus(bearer('admin'))).toBe(401);
      expect(await drivesStatus(oldSession('scoped'))).toBe(200);
      expect(await drivesStatus(bearer('scoped'))).toBe(200);
      const { rootUrl } = wire();
      const shareKey = computePathKey(WIRE_SEEDS.admin, `${rootUrl}/public`);
      const share = await wire().app.inject({
        method: 'GET',
        url: `/api/path${rootUrl}/public?k=${shareKey}`,
      });
      expect(share.statusCode).toBe(200);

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
    },
  );
});

describe('revokeSessions: all insiders', () => {
  it(
    "ends every insider's sessions and rotates every existing MCP key",
    {
      meta: {
        harm: 'access',
        catches: "Revoking everyone's sessions leaves some of them working.",
      },
    },
    async () => {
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
      for (const email of [...Object.values(WIRE_EMAILS), DENIED_EMAIL]) {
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
        await drivesStatus({}, computeInsiderKey(WIRE_SEEDS.primary)),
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
            email: DENIED_EMAIL,
          },
          {
            kind: 'mcp_key_rotated',
            actor: WIRE_EMAILS.admin,
            email: WIRE_EMAILS.noSeed,
          },
        ]),
      );
      expect(logged).toHaveLength(5);
    },
  );
});
