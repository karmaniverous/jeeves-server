/**
 * The origin of the links an MCP key is handed is `publicUrl` only (T30,
 * #351 finding 4): a `/mcp` tool call is an inject whose `Host` is
 * `localhost:80`, so with `trustProxyHeaders` and no `publicUrl` a
 * `downloadLink` used to answer `http://localhost:80/…`. Without
 * `publicUrl` an MCP key's `downloadLink` is 501 and its `fileContent`
 * links carry no `url`; other callers still take the trusted headers.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import {
  dropPublicOrigin,
  MCP_KEYS,
  type McpWire,
  startMcpWire,
} from './testing/mcpWire.js';

let mcp: McpWire;
let root: string;

beforeAll(async () => {
  mcp = await startMcpWire();
  root = mcp.wire.rootUrl;
});

beforeEach(() => {
  mcp.apply();
  dropPublicOrigin(true);
});

afterAll(async () => {
  mcp.apply();
  await mcp.wire.close();
});

const HOST = { host: 'proxy.example', 'x-forwarded-proto': 'https' };
const ADMIN_MCP = { ...HOST, authorization: `Bearer ${MCP_KEYS.admin}` };
const adminSession = () => ({
  ...HOST,
  cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`,
});

/** GET a URL; status and JSON body. */
async function get(url: string, headers: Record<string, string>) {
  const res = await mcp.wire.app.inject({ method: 'GET', url, headers });
  return {
    status: res.statusCode,
    body: res.json<{
      code?: string;
      url?: string;
      links?: { path: string; url?: string }[];
    }>(),
  };
}

describe('with trustProxyHeaders and no publicUrl', () => {
  it("answers an MCP key's downloadLink 501, never a header origin", async () => {
    const r = await get(`/api/download-link${root}/report.pdf`, ADMIN_MCP);
    expect([r.status, r.body.code]).toEqual([501, 'SERVER_NOT_CONFIGURED']);
  });

  it('still takes the trusted headers for a session', async () => {
    const r = await get(`/api/download-link${root}/report.pdf`, adminSession());
    expect(r.status).toBe(200);
    expect(r.body.url).toMatch(/^https:\/\/proxy\.example\/api\/raw\//);
  });

  it("gives an MCP key's fileContent links no url, and a session's one", async () => {
    const url = `/api/file${root}/doc.md?raw=1&links=1`;
    const key = await get(url, ADMIN_MCP);
    expect(key.body.links?.length).toBeGreaterThan(0);
    for (const link of key.body.links ?? []) expect(link.url).toBeUndefined();
    const session = await get(url, adminSession());
    expect(session.body.links?.[0]?.url).toMatch(/^https:\/\/proxy\.example\//);
  });
});
