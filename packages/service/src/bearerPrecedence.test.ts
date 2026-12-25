/**
 * Bearer precedence (Decision 59) through the real app: a bearer header alone decides who is calling, so a session cookie, a machine key or a share key sent beside it is ignored and an MCP key never falls back to a share credential.
 */

import {
  computeInsiderKey,
  computePathKey,
} from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from './test/wire/wireFixture.js';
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
    body: jsonBody<{ code: string }>(res),
  };
}

describe('a bearer header alone decides who is calling', () => {
  it('ignores a session cookie beside the MCP key', async () => {
    const doc = `/api/file${mcp.wire.rootUrl}/doc.md`;
    expect((await get(doc, adminSession())).status).toBe(200);
    const res = await get(doc, { ...SCOPED_MCP, ...adminSession() });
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
    const doc = `/api/file${mcp.wire.rootUrl}/doc.md`;
    const res = await get(`${doc}?k=${k}`, SCOPED_MCP);
    expect(res.body.code).toBe('SERVER_OUT_OF_SCOPE');
    expect((await get(`${doc}?key=${k}`, SCOPED_MCP)).status).toBe(403);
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
