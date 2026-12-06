/**
 * The config file's companions are built-in protected paths (Decision 71;
 * T30, #351 finding 2): an MCP key can't create, write or read jeeves'
 * config lock folder `<config>.lock`, its `.takeover` guard or the
 * write path's temporary files beside the config, under its name
 * `.<name>.jeeves-tmp-<id>` and 3.17's `.<name>.<hex>.tmp` (Decision 112).
 * Before T30 an MCP key could hold the lock (a folder it kept fresh), so
 * revocation and key rotation answered 409 while the key still worked.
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

/** A temporary file of the config: the write path's name, and 3.17's. */
const TEMPS = [
  '.config.json.jeeves-tmp-0123456789ab',
  '.config.json.0123456789ab.tmp',
];

describe("the config's companions, for an unscoped insider's MCP key", () => {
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
      ADMIN_MCP,
      {},
    );
    expect([res.status, res.code]).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
    expect(fs.existsSync(`${getConfig().configPath}${suffix}`)).toBe(false);
  });

  it.each(TEMPS)(
    'refuses to create the temporary file %s beside the config',
    async (TEMP) => {
      const res = await send(
        'POST',
        `/api/create-file${mcp.configDirUrl}/${TEMP}`,
        ADMIN_MCP,
        { content: 'x' },
      );
      expect([res.status, res.code]).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
    },
  );

  it.each(TEMPS)(
    'reads and lists no temporary file a dead write left (%s); a session reaches only the 3.17 name (Decision 118)',
    async (TEMP) => {
      const temp = path.join(path.dirname(getConfig().configPath), TEMP);
      fs.writeFileSync(temp, '{"auth":{"sessionSecret":"leaked"}}');
      try {
        const file = `/api/file${mcp.configDirUrl}/${TEMP}`;
        expect((await send('GET', file, ADMIN_MCP)).code).toBe(
          'SERVER_OUT_OF_SCOPE',
        );
        expect(
          (await send('GET', `/api/raw${mcp.configDirUrl}/${TEMP}`, ADMIN_MCP))
            .status,
        ).toBe(403);
        // The current name is unreachable for every caller; 3.17's is
        // only fenced.
        const current = TEMP.includes('.jeeves-tmp-');
        expect((await send('GET', file, adminSession())).status).toBe(
          current ? 404 : 200,
        );
        const listing = `/api/path${mcp.configDirUrl}`;
        expect((await send('GET', listing, ADMIN_MCP)).names).not.toContain(
          TEMP,
        );
        expect(
          (await send('GET', listing, adminSession())).names.includes(TEMP),
        ).toBe(!current);
      } finally {
        fs.rmSync(temp, { force: true });
      }
    },
  );

  it('leaves other names beside the config alone', async () => {
    const res = await send(
      'POST',
      `/api/create-file${mcp.configDirUrl}/config.json.lock-notes.md`,
      ADMIN_MCP,
      { content: 'x' },
    );
    expect(res.status).toBe(200);
  });

  it('so it cannot hold the lock: key rotation and revocation still go through', async () => {
    await send('POST', `/api/create-directory${mcp.configUrl}.lock`, ADMIN_MCP);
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
