/**
 * The server's own files can be read and edited by scope, but never created,
 * moved or deleted, by any caller (3.22 Design 8): the config file, jeeves'
 * lock folder `<config>.lock` and its `.takeover` guard (whoever held the
 * lock would block key rotation and revocation; T30, #351 finding 2), and
 * the diagram cache. The write path's temporary files beside the config are
 * unreachable for everyone (Decision 118); 3.17's name for them is an
 * ordinary file, reached by scope.
 */

import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { getConfig } from './config/index.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import {
  jsonBody,
  MCP_KEYS,
  type McpWire,
  startMcpWire,
} from './testing/mcpWire.js';

let mcp: McpWire;

beforeAll(async () => {
  mcp = await startMcpWire();
});

beforeEach(() => {
  mcp.apply();
});

afterAll(async () => {
  await mcp.wire.close();
});

const ADMIN_MCP = { authorization: `Bearer ${MCP_KEYS.admin}` };
const adminSession = () => ({
  cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`,
});

/** Send a request; status, error code and entry names. */
async function send(
  method: 'GET' | 'POST' | 'PUT',
  url: string,
  headers: Record<string, string>,
  payload?: object,
) {
  const res = await mcp.wire.app.inject({ method, url, headers, payload });
  const body = jsonBody<{ code: string; entries: { name: string }[] }>(res);
  return {
    status: res.statusCode,
    code: body.code,
    names: (body.entries ?? []).map((e) => e.name),
  };
}

/** Both ways an unscoped insider calls: through its MCP key and its session. */
const CALLERS = [
  ['an MCP key', () => ADMIN_MCP],
  ['a session', adminSession],
] as const;

const REFUSED = [403, 'SERVER_FORBIDDEN'];

describe.each(CALLERS)('for an unscoped insider through %s', (_who, caller) => {
  it.each([
    ['directoryCreate the lock folder', '/api/create-directory', '.lock'],
    ['fileCreate in the lock folder', '/api/create-file', '.lock/keepalive'],
    ['fileCreate the lock as a file', '/api/create-file', '.lock'],
    [
      'directoryCreate the takeover guard',
      '/api/create-directory',
      '.lock.takeover',
    ],
  ])('refuses: %s', async (_name, route, suffix) => {
    const res = await send(
      'POST',
      `${route}${mcp.configUrl}${suffix}`,
      caller(),
      {},
    );
    expect([res.status, res.code]).toEqual(REFUSED);
    expect(fs.existsSync(`${getConfig().configPath}${suffix}`)).toBe(false);
  });

  it('refuses to upload into the lock folder', async () => {
    const res = await mcp.wire.app.inject({
      method: 'PUT',
      url: `/api/upload${mcp.configUrl}.lock/keepalive`,
      headers: { ...caller(), 'content-type': 'application/octet-stream' },
      payload: Buffer.from('x'),
    });
    expect([res.statusCode, jsonBody<{ code: string }>(res).code]).toEqual(
      REFUSED,
    );
  });

  it('refuses to delete, move, rename or copy them', async () => {
    const lock = `${getConfig().configPath}.lock`;
    fs.mkdirSync(lock);
    try {
      for (const url of [
        mcp.configUrl,
        `${mcp.configUrl}.lock`,
        mcp.diagramCacheUrl,
      ])
        for (const [route, body] of [
          ['delete', { userConfirmed: true }],
          ['rename', { name: 'other', userConfirmed: true }],
          ['move', { destination: mcp.wire.rootUrl, userConfirmed: true }],
          ['copy', { destination: mcp.wire.rootUrl }],
        ] as const) {
          const res = await send('POST', `/api/${route}${url}`, caller(), body);
          expect([route, url, res.status, res.code]).toEqual([
            route,
            url,
            ...REFUSED,
          ]);
        }
      expect(fs.existsSync(lock)).toBe(true);
    } finally {
      fs.rmSync(lock, { recursive: true, force: true });
    }
  });

  it("neither reads nor lists a dead write's temporary file, and reaches 3.17's by scope", async () => {
    // The write path's name, and 3.17's.
    const names = [
      '.config.json.jeeves-tmp-0123456789ab',
      '.config.json.0123456789ab.tmp',
    ];
    const at = (name: string) =>
      path.join(path.dirname(getConfig().configPath), name);
    for (const name of names) fs.writeFileSync(at(name), '{}');
    try {
      const read = await Promise.all(
        names.map((n) =>
          send('GET', `/api/file${mcp.configDirUrl}/${n}`, caller()),
        ),
      );
      expect(read.map((r) => r.status)).toEqual([404, 200]);
      const listed = await send(
        'GET',
        `/api/path${mcp.configDirUrl}`,
        caller(),
      );
      expect(names.map((n) => listed.names.includes(n))).toEqual([false, true]);
    } finally {
      for (const name of names) fs.rmSync(at(name), { force: true });
    }
  });

  it('leaves other names beside the config alone', async () => {
    const res = await send(
      'POST',
      `/api/create-file${mcp.configDirUrl}/config.json.lock-notes.md`,
      caller(),
      { content: 'x' },
    );
    expect(res.status).toBe(200);
    fs.rmSync(`${getConfig().configPath}.lock-notes.md`);
  });
});

describe('the config lock', () => {
  it("can't be held through MCP: key rotation and revocation still go through", async () => {
    await send(
      'POST',
      `/api/create-directory${mcp.configUrl}.lock`,
      ADMIN_MCP,
      {},
    );
    const rotated = await send('POST', '/api/mcp-key/rotate', adminSession());
    expect(rotated.status).toBe(200);
    const revoked = await send('POST', '/api/revoke-sessions', adminSession(), {
      target: 'self',
    });
    expect(revoked.status).toBe(200);
    expect(
      (await send('GET', `/api/path${mcp.wire.rootUrl}`, ADMIN_MCP)).status,
    ).toBe(401);
  });
});
