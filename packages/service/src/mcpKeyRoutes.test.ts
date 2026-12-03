/**
 * `mcpKey`, `mcpKeyCreate` and `mcpKeyRotate` through the real app (Decisions 33, 35; next-mcp.md, MCP page; next-api.md): a plain read writes nothing; the key is created on first use in one locked write that reloads the running config, so it works at once; creating again returns the same key; rotating replaces it and leaves sessions and the login seed alone; every reply is `no-store` and names the public `/mcp` URL; events only after a write that succeeded.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import {
  computeInsiderKey,
  computeMcpKey,
} from '@karmaniverous/jeeves-server-core';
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
import { credentialFor } from './test/wire/wireCredentials.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from './test/wire/wireFixture.js';
import { dropPublicOrigin } from './testing/mcpWire.js';
import { withConfigLock } from './util/configPersist.js';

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

const getKey = (headers: Headers) =>
  inject({ method: 'GET', url: '/api/mcp-key', headers });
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
const configText = () => fs.readFileSync(getConfig().configPath, 'utf8');

/** The insider's MCP seed in the config file. */
const seedOf = (role: Role) =>
  configFile().insiders[WIRE_EMAILS[role]].mcpSeed as string | undefined;

/** A path share key (outsider), as a share link carries it. */
const shareKey = () =>
  new URLSearchParams(
    credentialFor({ share: 'path', path: '{root}/docs' }, wire).query,
  ).get('k') ?? '';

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

describe('mcpKey: reading', () => {
  it('answers nulls before a key exists, writes nothing, and is never cached', async () => {
    const before = configText();
    const res = await getKey(session('admin'));
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toEqual({
      key: null,
      createdAt: null,
      url: 'https://wire.test/mcp',
    });
    expect(configText()).toBe(before);
    expect(await keyEvents()).toEqual([]);
  });

  it('names no URL when the instance knows no public origin', async () => {
    dropPublicOrigin();
    const res = await createKey(session('admin'));
    expect(res.statusCode).toBe(200);
    expect(res.json<KeyReply>().url).toBeNull();
  });
});

describe('mcpKeyCreate: key on first use', () => {
  it('writes a seed, answers its key, and the key works at once', async () => {
    const res = await createKey(session('admin'));
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = res.json<KeyReply>();
    const seed = seedOf('admin');
    expect(seed).toMatch(/^[0-9a-f]{64}$/);
    expect(body.key).toBe(computeMcpKey(seed ?? ''));
    expect(body.url).toBe('https://wire.test/mcp');
    expect(Date.parse(body.createdAt ?? '')).not.toBeNaN();
    expect(configFile().insiders[WIRE_EMAILS.admin].mcpKeyCreatedAt).toBe(
      body.createdAt,
    );
    // Reloaded: the new key is an identity without a restart.
    expect(await drivesStatus(bearerOf(body.key))).toBe(200);
    expect((await getKey(session('admin'))).json()).toEqual(body);
    expect(await keyEvents()).toEqual([
      { kind: 'mcp_key_created', actor: WIRE_EMAILS.admin },
    ]);
  });

  it('returns the existing key, writing and logging nothing', async () => {
    const first = (await createKey(session('admin'))).json<KeyReply>();
    const before = configText();
    const again = await createKey(session('admin'));
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual(first);
    expect(configText()).toBe(before);
    expect(await keyEvents()).toHaveLength(1);
  });

  it("gives each insider their own key, touching no one else's entry", async () => {
    const admin = (await createKey(session('admin'))).json<KeyReply>();
    const scoped = (await createKey(session('scoped'))).json<KeyReply>();
    expect(scoped.key).toBe(computeMcpKey(seedOf('scoped') ?? ''));
    expect(scoped.key).not.toBe(admin.key);
    expect((await getKey(session('admin'))).json()).toEqual(admin);
  });
});

describe('mcpKeyRotate', () => {
  it('replaces the key; sessions and the login seed are untouched', async () => {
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
  });

  it('logs a first key as created', async () => {
    const res = await rotateKey(session('admin'));
    expect(res.statusCode).toBe(200);
    expect(await keyEvents()).toEqual([
      { kind: 'mcp_key_created', actor: WIRE_EMAILS.admin },
    ]);
  });
});

describe('MCP-key routes: browser sessions only', () => {
  const routes = [
    ['mcpKey', 'GET', '/api/mcp-key'],
    ['mcpKeyCreate', 'POST', '/api/mcp-key'],
    ['mcpKeyRotate', 'POST', '/api/mcp-key/rotate'],
  ] as const;

  it.each(routes)(
    '%s refuses an MCP key, machine, login-seed and share keys, and no credential',
    async (_name, method, url) => {
      const mcpKey = (await createKey(session('admin'))).json<KeyReply>().key;
      const before = configText();
      const cases: [Headers, string | undefined, number][] = [
        [bearerOf(mcpKey), undefined, 403],
        [{}, computeInsiderKey(WIRE_SEEDS.primary), 403],
        // Not an identity on this entry (no `loginSeedKey`): no credential.
        [{}, computeInsiderKey(WIRE_SEEDS.admin), 401],
        // A share credential (an outsider share key, here of another path)
        // is no identity on these routes: it pins "no share credential",
        // not the session-only rule.
        [{}, shareKey(), 401],
        [{}, undefined, 401],
      ];
      for (const [headers, k, status] of cases) {
        const res = await inject({
          method,
          url: `${url}${k ? `?k=${k}` : ''}`,
          headers,
        });
        expect(res.statusCode).toBe(status);
        expect(res.body).not.toContain(mcpKey);
      }
      expect(configText()).toBe(before);
    },
  );
});

describe('MCP-key routes: a failed write', () => {
  it.each([
    ['mcpKeyCreate', createKey],
    ['mcpKeyRotate', rotateKey],
  ] as const)(
    '%s answers 409 while another write holds the lock, and logs nothing',
    async (_name, send) => {
      const res = await withConfigLock(() => send(session('admin')));
      expect([res.statusCode, res.json<{ code: string }>().code]).toEqual([
        409,
        'SERVER_CONFLICT',
      ]);
      expect(seedOf('admin')).toBeUndefined();
      expect(await keyEvents()).toEqual([]);
    },
  );

  it('answers 500 when the file cannot be written as valid config, and logs nothing', async () => {
    const config = configFile() as Record<string, unknown>;
    // The running config stays loaded; the file on disk no longer loads.
    config.port = 'not a port';
    fs.writeFileSync(getConfig().configPath, JSON.stringify(config));
    const res = await rotateKey(session('admin'));
    expect(res.statusCode).toBe(500);
    expect(await keyEvents()).toEqual([]);
  });
});
