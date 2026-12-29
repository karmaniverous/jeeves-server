import { INITIALIZE, rpcTo } from '@karmaniverous/jeeves/mcp/testing';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { patchConfig } from './testing/grantWire.js';
import { bearer, buildServerApp } from './testing/mcpClient.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;

beforeAll(async () => {
  mcp = await startMcpWire();
});

afterAll(async () => {
  await mcp.wire.close();
});

const ORIGIN = 'https://inspector.example';
const ADMIN = bearer(MCP_KEYS.admin);

describe('mcp.allowedOrigins', () => {
  let narrowed: FastifyInstance;

  beforeAll(async () => {
    mcp.wire.reset();
    mcp.apply();
    patchConfig({ mcp: { allowedOrigins: ['claude.ai'] } });
    narrowed = await buildServerApp();
    // The running config goes back to the MCP one; the app keeps its own.
    mcp.apply();
  });

  afterAll(async () => {
    await narrowed.close();
  });

  it.each([
    ['a listed origin', 'https://claude.ai', 200],
    ['an origin not listed', ORIGIN, 403],
  ])(
    'narrowed to a list, answers %s with %i',
    {
      meta: {
        harm: 'access',
        catches:
          "A website that the operator did not list can call the instance from a visitor's browser.",
      },
    },
    async (_n, origin, status) => {
      const res = await rpcTo(narrowed, 'initialize', INITIALIZE, {
        headers: { ...ADMIN, origin },
      });
      expect(res.statusCode).toBe(status);
    },
  );
});
