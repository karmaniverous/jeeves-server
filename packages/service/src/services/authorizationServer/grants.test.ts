import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const appendEvent = vi.hoisted(() => vi.fn());
vi.mock('../eventQueue.js', () => ({ appendEvent }));

const { activeFixture } =
  await import('../../testing/authorizationServerFixture.js');
const { createGrant } = await import('./grants.js');
const { tokenHash } = await import('./tokens.js');

type Active = Awaited<ReturnType<typeof activeFixture>>;

const T0 = Date.parse('2026-12-07T12:00:00.000Z');
const CLIENT = 'https://claude.ai/oauth/claude-client.json';

let dir: string;
let as: Active;

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grants-'));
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

describe('createGrant', () => {
  it(
    'never logs a token or a hash',
    {
      meta: {
        harm: 'secrets',
        catches: "An app's tokens are written to the event log.",
      },
    },
    async () => {
      const { tokens } = await connect();
      const logged = JSON.stringify(appendEvent.mock.calls);
      expect(logged).not.toContain(tokens.accessToken);
      expect(logged).not.toContain(tokens.refreshToken);
      expect(logged).not.toContain(tokenHash(tokens.refreshToken));
    },
  );
});
