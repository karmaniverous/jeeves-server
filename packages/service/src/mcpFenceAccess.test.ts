/**
 * The MCP fence (Decision 71) and bearer precedence (Decision 59) through the real app: an unscoped insider's MCP key can't read, write, list or resolve the server's config file, its diagram cache or an `mcp.scopes` path, while the same insider's session still can; a bearer header alone decides who is calling, so a session cookie, a machine key or a share key sent beside it is ignored and an MCP key never falls back to a share credential.
 */

import {
  computeInsiderKey,
  computePathKey,
} from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { getConfig } from './config/index.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from './test/wire/wireFixture.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;

beforeAll(async () => {
  mcp = await startMcpWire();
});

afterAll(async () => {
  await mcp.wire.close();
});

const ADMIN_MCP = { authorization: `Bearer ${MCP_KEYS.admin}` };
const SCOPED_MCP = { authorization: `Bearer ${MCP_KEYS.scoped}` };
const adminSession = () => ({
  cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`,
});

/**
 * GET a URL with headers.
 *
 * @param url - The URL.
 * @param headers - The headers.
 * @returns Status and parsed body.
 */
async function get(url: string, headers: Record<string, string>) {
  const res = await mcp.wire.app.inject({ method: 'GET', url, headers });
  return {
    status: res.statusCode,
    body: String(res.headers['content-type']).includes('json')
      ? res.json<{ code?: string; entries?: { name: string }[] }>()
      : {},
  };
}

const names = (body: { entries?: { name: string }[] }) =>
  (body.entries ?? []).map((e) => e.name);

describe("the MCP fence on an unscoped insider's MCP key", () => {
  it.each([
    ['fileContent', (u: string) => `/api/file${u}`],
    ['raw', (u: string) => `/api/raw${u}`],
    ['browse', (u: string) => `/api/path${u}`],
    ['linkInfo', (u: string) => `/api/link-info${u}`],
  ])('%s refuses the config file the service loaded', async (_name, url) => {
    const res = await get(url(mcp.configUrl), ADMIN_MCP);
    expect([res.status, res.body.code]).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
  });

  it('fileWrite refuses the config file, and writes nothing', async () => {
    const res = await mcp.wire.app.inject({
      method: 'PUT',
      url: `/api/file${mcp.configUrl}`,
      headers: ADMIN_MCP,
      payload: { content: '{}' },
    });
    expect(res.statusCode).toBe(403);
    expect(
      (await get(`/api/file${mcp.configUrl}`, adminSession())).status,
    ).toBe(200);
  });

  it('resolvePath refuses the config file', async () => {
    const fsPath = encodeURIComponent(getConfig().configPath);
    const res = await get(`/api/resolve-path?fsPath=${fsPath}`, ADMIN_MCP);
    expect(res.body.code).toBe('SERVER_OUT_OF_SCOPE');
  });

  it('hides the config file from the listing of its folder', async () => {
    const session = await get(`/api/path${mcp.configDirUrl}`, adminSession());
    const key = await get(`/api/path${mcp.configDirUrl}`, ADMIN_MCP);
    expect(names(session.body)).toContain('config.json');
    expect(key.status).toBe(200);
    expect(names(key.body)).not.toContain('config.json');
  });

  it('refuses the diagram cache and hides it from listings', async () => {
    const parent = mcp.diagramCacheUrl.replace(/\/[^/]+$/, '');
    expect(
      (await get(`/api/path${mcp.diagramCacheUrl}`, ADMIN_MCP)).status,
    ).toBe(403);
    expect(
      names((await get(`/api/path${parent}`, ADMIN_MCP)).body),
    ).not.toContain('diagram-cache');
    expect(
      names((await get(`/api/path${parent}`, adminSession())).body),
    ).toContain('diagram-cache');
  });

  it('refuses an mcp.scopes path and hides it, for every MCP key', async () => {
    const secret = `/api/file${mcp.wire.rootUrl}/private/secret.md`;
    expect((await get(secret, ADMIN_MCP)).body.code).toBe(
      'SERVER_OUT_OF_SCOPE',
    );
    expect((await get(secret, adminSession())).status).toBe(200);
    const root = await get(`/api/path${mcp.wire.rootUrl}`, ADMIN_MCP);
    expect(names(root.body)).toContain('public');
    expect(names(root.body)).not.toContain('private');
  });

  it("keeps a scoped insider's MCP key inside the insider's scopes", async () => {
    const inScope = `/api/file${mcp.wire.rootUrl}/public/shared.md`;
    expect((await get(inScope, SCOPED_MCP)).status).toBe(200);
    expect(
      (await get(`/api/file${mcp.wire.rootUrl}/doc.md`, SCOPED_MCP)).body.code,
    ).toBe('SERVER_OUT_OF_SCOPE');
  });
});

describe('a bearer header alone decides who is calling', () => {
  it('ignores a session cookie beside the MCP key', async () => {
    const res = await get(`/api/file${mcp.configUrl}`, {
      ...ADMIN_MCP,
      ...adminSession(),
    });
    expect(res.body.code).toBe('SERVER_OUT_OF_SCOPE');
  });

  it('refuses an invalid bearer token even beside a valid session', async () => {
    const res = await get(`/api/file${mcp.wire.rootUrl}/doc.md`, {
      authorization: 'Bearer nope',
      ...adminSession(),
    });
    expect(res.status).toBe(401);
  });

  it('ignores a machine key passed as k (a model-supplied tool input)', async () => {
    const k = computeInsiderKey(WIRE_SEEDS.primary);
    const res = await get(`/api/file${mcp.configUrl}?k=${k}`, ADMIN_MCP);
    expect(res.body.code).toBe('SERVER_OUT_OF_SCOPE');
    expect(
      (await get(`/api/file${mcp.configUrl}?key=${k}`, ADMIN_MCP)).status,
    ).toBe(403);
  });

  it('never falls back to a share key beside the MCP key', async () => {
    const path = `${mcp.wire.rootUrl}/doc.md`;
    const k = computePathKey(WIRE_SEEDS.admin, path);
    expect((await get(`/api/file${path}?k=${k}`, {})).status).toBe(200);
    const res = await get(`/api/file${path}?k=${k}`, SCOPED_MCP);
    expect(res.body.code).toBe('SERVER_OUT_OF_SCOPE');
  });

  it("serves a download link fetched with its signer's MCP key", async () => {
    const path = `${mcp.wire.rootUrl}/public/shared.md`;
    const k = computePathKey(WIRE_SEEDS.admin, path);
    expect((await get(`/api/raw${path}?k=${k}`, ADMIN_MCP)).status).toBe(200);
  });

  it('authStatus ignores URL credentials and a session under an invalid bearer token', async () => {
    const k = computeInsiderKey(WIRE_SEEDS.primary);
    const res = await get(`/api/auth/status?k=${k}`, {
      authorization: 'Bearer nope',
      ...adminSession(),
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ authenticated: false, isInsider: false });
  });
});
