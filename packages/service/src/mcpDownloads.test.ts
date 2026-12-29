import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;

const event = (key: string) => ({ 'x-jeeves-event-key': key });

beforeAll(async () => {
  mcp = await startMcpWire();
  fs.writeFileSync(path.join(mcp.wire.contentDir, 'outside.md'), '# Out\n');
});

afterAll(async () => {
  await mcp.wire.close();
});

describe('X-Jeeves-Event-Key on the downloads', () => {
  it.each([
    '/api/file{root}/public/shared.md',
    '/api/path{root}/public',
    '/api/export-cache{root}/public/shared.md',
    '/config',
  ])(
    'is no credential on %s',
    {
      meta: {
        harm: 'access',
        catches: 'The key for filing conversations also opens downloads.',
      },
    },
    async (url) => {
      const res = await mcp.wire.app.inject({
        method: url.startsWith('/api/export-cache') ? 'DELETE' : 'GET',
        url: url.replaceAll('{root}', mcp.wire.rootUrl),
        headers: event(MCP_KEYS.admin),
      });
      expect(res.statusCode).toBeGreaterThanOrEqual(400);
      expect(res.statusCode).not.toBe(403);
    },
  );
});
