import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const appendEvent = vi.hoisted(() => vi.fn());
vi.mock('../eventQueue.js', () => ({ appendEvent }));

const { activeFixture, GRANT_INSIDER, grantConfig, grantInsider } =
  await import('../../testing/authorizationServerFixture.js');
const { createGrant } = await import('./grants.js');
const { stopAuthorizationServer } = await import('./runtime.js');
const { sweepGrants } = await import('./sweep.js');

const DAY = 86_400_000;
const T0 = Date.parse('2026-12-01T00:00:00.000Z');

let dir: string;
let grantDir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sweep-'));
  grantDir = path.join(dir, 'grants');
  appendEvent.mockClear();
});

afterEach(() => {
  stopAuthorizationServer();
  vi.useRealTimers();
  fs.rmSync(dir, { recursive: true, force: true });
});

type Active = Awaited<ReturnType<typeof activeFixture>>;

const connect = (as: Active, insider: string, client: string, at: number) =>
  createGrant(
    as,
    {
      insider,
      clientId: `https://${client}.example/c.json`,
      clientName: client,
      resource: 'mcp',
      permission: 'read',
    },
    at,
  );

describe('sweepGrants', () => {
  it(
    'deletes idle and orphaned grants, keeps the rest, and forgets expired tokens',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'The daily clean-up also deletes connections that are still in use.',
      },
    },
    async () => {
      const as = await activeFixture(grantDir);
      const now = T0 + 30 * DAY;
      const idle = await connect(as, GRANT_INSIDER, 'idle', T0);
      const live = await connect(as, GRANT_INSIDER, 'live', T0 + 1);
      const orphan = await connect(as, 'gone@example.com', 'orphan', now - DAY);
      const cutOff = await connect(as, GRANT_INSIDER, 'cut', now - DAY);
      const config = grantConfig(grantDir, {
        resolvedInsiders: [
          grantInsider({ sessionsValidFrom: new Date(now - 1).toISOString() }),
        ],
      });
      appendEvent.mockClear();

      expect(await sweepGrants(as, config, now)).toEqual({
        grants: 2,
        tokens: 2,
      });

      expect(
        as.store
          .list()
          .map((g) => g.id)
          .sort(),
      ).toEqual([live.grant.id, cutOff.grant.id].sort());
      expect(appendEvent.mock.calls.map(([e]) => e as unknown)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ grantId: idle.grant.id, reason: 'idle' }),
          expect.objectContaining({
            grantId: orphan.grant.id,
            reason: 'insiderRemoved',
            actor: 'gone@example.com',
          }),
        ]),
      );
      expect(appendEvent).toHaveBeenCalledTimes(2);
    },
  );
});
