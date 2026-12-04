/**
 * A destructive operation without a body changes nothing and answers 428,
 * as without `userConfirmed` (Decision 44; T30, #351 finding 9): the body
 * defaults to `{}`. Before T30 a plain HTTP call with no body got 400
 * `FST_ERR_VALIDATION` ("expected object, received null").
 */

import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;

beforeAll(async () => {
  mcp = await startMcpWire();
});

afterAll(async () => {
  await mcp.wire.close();
});

const ADMIN_MCP = { authorization: `Bearer ${MCP_KEYS.admin}` };

/** POST with no body at all. */
async function bare(route: string, rel: string) {
  const res = await mcp.wire.app.inject({
    method: 'POST',
    url: `/api/${route}${mcp.wire.rootUrl}/${rel}`,
    headers: ADMIN_MCP,
  });
  return {
    status: res.statusCode,
    body: res.json<{ code: string; message: string }>(),
  };
}

describe('a destructive call with no body', () => {
  it('pathDelete answers 428 and deletes nothing', async () => {
    const res = await bare('delete', 'doc.md');
    expect([res.status, res.body.code]).toEqual([
      428,
      'SERVER_CONFIRMATION_REQUIRED',
    ]);
    expect(fs.existsSync(path.join(mcp.wire.contentDir, 'doc.md'))).toBe(true);
  });

  it.each([
    ['pathMove', 'move', 'destination'],
    ['pathRename', 'rename', 'name'],
  ])(
    '%s names its missing field (400), not a missing body',
    async (_entry, route, field) => {
      const res = await bare(route, 'doc.md');
      expect([res.status, res.body.code]).toEqual([400, 'FST_ERR_VALIDATION']);
      expect(res.body.message).toContain(`body/${field}`);
      expect(fs.existsSync(path.join(mcp.wire.contentDir, 'doc.md'))).toBe(
        true,
      );
    },
  );
});
