import { toToolName } from '@karmaniverous/jeeves/catalog';
import { INITIALIZE, rpcTo } from '@karmaniverous/jeeves/mcp/testing';
import { computeInsiderKey } from '@karmaniverous/jeeves-server-core';
import { MCP_TOOL_PREFIX } from '@karmaniverous/jeeves-server-mcp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import {
  MCP_API_KEY_ERROR,
  MCP_COOKIE_ERROR,
  MCP_KEY_REQUIRED_ERROR,
} from './mcp/mcpAuthenticate.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from './test/wire/wireFixture.js';
import { bearer, connectMcp } from './testing/mcpClient.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;

beforeAll(async () => {
  mcp = await startMcpWire();
});

afterAll(async () => {
  await mcp.wire.close();
});

/** An `initialize` with these headers. */
const initialize = (headers: Record<string, string>) =>
  rpcTo(mcp.wire.app, 'initialize', INITIALIZE, { headers });

const ADMIN = bearer(MCP_KEYS.admin);
const SESSION = `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`;

describe('front door', () => {
  it.each([
    ['no credential', {}, MCP_KEY_REQUIRED_ERROR],
    ['a session cookie alone', { cookie: SESSION }, MCP_COOKIE_ERROR],
    [
      'a session cookie beside a valid MCP key',
      { ...ADMIN, cookie: `theme=dark; ${SESSION}` },
      MCP_COOKIE_ERROR,
    ],
    [
      'X-API-Key beside a valid MCP key',
      { ...ADMIN, 'x-api-key': 'anything' },
      MCP_API_KEY_ERROR,
    ],
    ['an invalid bearer token', bearer('nope'), 'Invalid bearer token'],
    [
      "an insider's key as a bearer token",
      bearer(computeInsiderKey(WIRE_SEEDS.admin)),
      'Invalid bearer token',
    ],
    [
      'the MCP key of an insider with no login seed',
      bearer(MCP_KEYS.noSeed),
      'Invalid bearer token',
    ],
    [
      'a Basic Authorization header',
      { authorization: 'Basic eDp5' },
      MCP_KEY_REQUIRED_ERROR,
    ],
  ])(
    'refuses %s with 401',
    {
      meta: {
        harm: 'access',
        catches: 'The MCP endpoint answers without a valid MCP key.',
      },
    },
    async (_name, headers, message) => {
      const res = await initialize(headers);
      expect(res.statusCode).toBe(401);
      expect(res.json()).toMatchObject({
        code: 'SERVER_UNAUTHORIZED',
        message,
      });
    },
  );
});

describe('forwarded headers', () => {
  it(
    "sends a tool call the caller's authorization and no other header",
    {
      meta: {
        harm: 'access',
        catches:
          'What a client sends beside its key, such as an address or a cookie, changes what a tool call may do.',
      },
    },
    async () => {
      const client = await connectMcp(mcp.wire.app, MCP_KEYS.admin);
      const inject = vi.spyOn(mcp.wire.app, 'inject');
      try {
        await client.callTool({
          name: toToolName(MCP_TOOL_PREFIX, 'authStatus'),
          arguments: {},
        });
        const calls = inject.mock.calls.map(
          ([options]: unknown[]) =>
            options as { url?: string; headers?: object },
        );
        const toolCall = calls.find((c) =>
          c.url?.startsWith('/api/auth/status'),
        );
        expect(toolCall).toBeDefined();
        const names = Object.keys(toolCall?.headers ?? {}).map((h) =>
          h.toLowerCase(),
        );
        expect(names).toContain('authorization');
        expect(names).not.toContain('cookie');
        expect(names).not.toContain('x-api-key');
        expect(names).not.toContain('mcp-protocol-version');
      } finally {
        inject.mockRestore();
        await client.close();
      }
    },
  );
});
