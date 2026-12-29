import fs from 'node:fs';

import { computeMcpKey } from '@karmaniverous/jeeves-server-core';
import type { InjectOptions } from 'fastify';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { getConfig } from './config/index.js';
import { startWireApp, type WireApp } from './test/wire/wireApp.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';

type Headers = Record<string, string>;
type Role = 'admin' | 'scoped';

let wire: WireApp;

beforeAll(async () => {
  wire = await startWireApp();
});

afterAll(async () => {
  await wire.close();
});

beforeEach(() => {
  wire.reset();
});

afterEach(() => {
  wire.reset();
});

const session = (role: Role): Headers => ({
  cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS[role], WIRE_SESSION_SECRET)}`,
});

/** An MCP key's bearer header. */
const bearerOf = (key: string | null): Headers => ({
  authorization: `Bearer ${String(key)}`,
});

const inject = (options: InjectOptions) => wire.app.inject(options);

const createKey = (headers: Headers) =>
  inject({ method: 'POST', url: '/api/mcp-key', headers });
const rotateKey = (headers: Headers) =>
  inject({ method: 'POST', url: '/api/mcp-key/rotate', headers });

interface KeyReply {
  key: string | null;
  createdAt: string | null;
  url: string | null;
}

/** The config file as written. */
const configFile = () =>
  JSON.parse(fs.readFileSync(getConfig().configPath, 'utf8')) as {
    insiders: Record<string, Record<string, unknown>>;
  };

/** The insider's MCP seed in the config file. */
const seedOf = (role: Role) =>
  configFile().insiders[WIRE_EMAILS[role]].mcpSeed as string | undefined;

/** The status of `drives` with these headers (200 while they hold). */
const drivesStatus = async (headers: Headers, k?: string) =>
  (
    await inject({
      method: 'GET',
      url: `/api/drives${k ? `?k=${k}` : ''}`,
      headers,
    })
  ).statusCode;

/** The MCP-key events in the event log. */
async function keyEvents() {
  const res = await inject({
    method: 'GET',
    url: '/api/events?limit=100',
    headers: session('admin'),
  });
  expect(res.statusCode).toBe(200);
  return res
    .json<Record<string, unknown>[]>()
    .filter((e) => String(e.kind).startsWith('mcp_key_'))
    .map((e) => ({ kind: e.kind, actor: e.actor }));
}

describe('mcpKeyRotate', () => {
  it(
    'replaces the key; sessions and the login seed are untouched',
    {
      meta: {
        harm: 'access',
        catches: 'The old MCP key still works after it was replaced.',
      },
    },
    async () => {
      const old = (await createKey(session('admin'))).json<KeyReply>();
      const loginSeed = configFile().insiders[WIRE_EMAILS.admin].seed;
      const res = await rotateKey(session('admin'));
      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      const rotated = res.json<KeyReply>();
      expect(rotated.key).not.toBe(old.key);
      expect(rotated.key).toBe(computeMcpKey(seedOf('admin') ?? ''));
      expect(await drivesStatus(bearerOf(old.key))).toBe(401);
      expect(await drivesStatus(bearerOf(rotated.key))).toBe(200);
      expect(await drivesStatus(session('admin'))).toBe(200);
      expect(configFile().insiders[WIRE_EMAILS.admin].seed).toBe(loginSeed);
      expect(await keyEvents()).toEqual([
        { kind: 'mcp_key_rotated', actor: WIRE_EMAILS.admin },
        { kind: 'mcp_key_created', actor: WIRE_EMAILS.admin },
      ]);
    },
  );
});
