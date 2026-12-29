import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;
let root: string;

beforeAll(async () => {
  mcp = await startMcpWire();
  root = mcp.wire.rootUrl;
});

beforeEach(() => {
  mcp.wire.reset();
  mcp.apply();
});

afterAll(async () => {
  await mcp.wire.close();
});

const ADMIN_MCP = { authorization: `Bearer ${MCP_KEYS.admin}` };
const onDisk = (rel: string) =>
  fs.readFileSync(path.join(mcp.wire.contentDir, rel));

/** Inject a request: status and JSON body. */
async function call(
  method: 'GET' | 'PUT' | 'POST',
  url: string,
  headers: Record<string, string>,
  payload?: object,
) {
  const res = await mcp.wire.app.inject({ method, url, headers, payload });
  return {
    status: res.statusCode,
    body: res.json<{ sha256?: string; code?: string; message?: string }>(),
  };
}

const write = (
  rel: string,
  headers: Record<string, string>,
  payload: { content: string; expectedSha256?: string },
) => call('PUT', `/api/file${root}/${rel}`, headers, payload);

describe('fileWrite expectedSha256', () => {
  it(
    'is required with an MCP key (400 naming it), and nothing is written',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Claude overwrites a file without having read its latest version.',
      },
    },
    async () => {
      const before = onDisk('doc.md');
      const res = await write('doc.md', ADMIN_MCP, { content: 'mine\n' });
      expect([res.status, res.body.code]).toEqual([
        400,
        'SERVER_INVALID_REQUEST',
      ]);
      expect(res.body.message).toContain('expectedSha256');
      expect(onDisk('doc.md').equals(before)).toBe(true);
    },
  );
});
