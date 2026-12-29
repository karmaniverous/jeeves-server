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
  it(
    'refuses an invalid bearer token even beside a valid session',
    {
      meta: {
        harm: 'access',
        catches: 'A wrong key is accepted because the browser is signed in.',
      },
    },
    async () => {
      const res = await get(`/api/file${mcp.wire.rootUrl}/doc.md`, {
        authorization: 'Bearer nope',
        ...adminSession(),
      });
      expect(res.status).toBe(401);
    },
  );

  it(
    'ignores a machine key passed as k (a model-supplied tool input)',
    {
      meta: {
        harm: 'access',
        catches:
          "Claude can raise its rights by passing another key as a tool's input.",
      },
    },
    async () => {
      const k = computeInsiderKey(WIRE_SEEDS.primary);
      const doc = `/api/file${mcp.wire.rootUrl}/doc.md`;
      const res = await get(`${doc}?k=${k}`, SCOPED_MCP);
      expect(res.body.code).toBe('SERVER_OUT_OF_SCOPE');
      expect((await get(`${doc}?key=${k}`, SCOPED_MCP)).status).toBe(403);
    },
  );

  it(
    'never falls back to a share key beside the MCP key',
    {
      meta: {
        harm: 'access',
        catches: 'A share link beside a key opens what the key may not.',
      },
    },
    async () => {
      const path = `${mcp.wire.rootUrl}/doc.md`;
      const k = computePathKey(WIRE_SEEDS.admin, path);
      expect((await get(`/api/file${path}?k=${k}`, {})).status).toBe(200);
      const res = await get(`/api/file${path}?k=${k}`, SCOPED_MCP);
      expect(res.body.code).toBe('SERVER_OUT_OF_SCOPE');
    },
  );
});
