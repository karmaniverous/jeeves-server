/**
 * `renderDiagram`'s body limit comes from `diagrams.render.maxSourceBytes`'
 * ceiling (Decision 53; T30, #351 owner decision 2): a source at the
 * ceiling, however JSON escapes it, reaches the route, which answers one
 * over the configured limit with its own 413. Before T30 Fastify's 1 MiB
 * default answered `FST_ERR_CTP_BODY_TOO_LARGE` for a source near it. The
 * jar is missing here, so a source the route accepts answers 501 without
 * rendering.
 */

import path from 'node:path';

import {
  CONFIG_LIMIT_CEILINGS,
  RENDER_DIAGRAM_BODY_LIMIT,
} from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';
import { readConfigFile, useRealJar } from './testing/realJar.js';

const CEILING = CONFIG_LIMIT_CEILINGS.diagramsRenderMaxSourceBytes;

let mcp: McpWire;

beforeAll(async () => {
  mcp = await startMcpWire();
  useRealJar(readConfigFile(), {
    plantuml: { jarPath: path.join(mcp.wire.dir, 'no.jar'), servers: [] },
    diagrams: { render: { maxSourceBytes: CEILING } },
  });
});

afterAll(async () => {
  await mcp.wire.close();
});

/** POST a PlantUML source; status and error code. */
async function render(source: string) {
  const payload = JSON.stringify({ type: 'plantuml', source });
  const res = await mcp.wire.app.inject({
    method: 'POST',
    url: '/api/render-diagram',
    headers: {
      authorization: `Bearer ${MCP_KEYS.admin}`,
      'content-type': 'application/json',
    },
    payload,
  });
  return {
    bytes: payload.length,
    status: res.statusCode,
    code: res.json<{ code: string }>().code,
  };
}

describe('renderDiagram body limit', () => {
  it('admits a source at the ceiling, even with every byte escaped', async () => {
    // A control character is the longest JSON escape: six bytes for one.
    const escaped = await render('\u0001'.repeat(CEILING));
    expect(escaped.bytes).toBeGreaterThan(6 * CEILING);
    expect(escaped.bytes).toBeLessThanOrEqual(RENDER_DIAGRAM_BODY_LIMIT);
    expect([escaped.status, escaped.code]).toEqual([
      501,
      'SERVER_NOT_CONFIGURED',
    ]);
    const plain = await render('a'.repeat(CEILING));
    expect([plain.status, plain.code]).toEqual([501, 'SERVER_NOT_CONFIGURED']);
  });

  it("answers a source over the configured limit with the route's own 413", async () => {
    const over = await render('a'.repeat(CEILING + 1));
    expect([over.status, over.code]).toEqual([413, 'SERVER_TOO_LARGE']);
  });
});
