// @vitest-environment node
/**
 * `server_render_diagram` through `/mcp` on the real jar: a PNG comes back as an MCP image result, an SVG as text, and a source the jar refuses as an error result with PlantUML's message (T30, #351 finding 25), never a picture of the error. Needs Java and the bundled jar (skipped without them, as `renderDiagram.test.ts` is).
 */

import { textOf } from '@karmaniverous/jeeves/mcp/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  connectMcp,
  type McpTestClient,
  routeErrorOf,
} from './testing/mcpClient.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';
import { readConfigFile, realJarReady, useRealJar } from './testing/realJar.js';

const SOURCE = '@startuml\nA -> B : OKMARK\n@enduml\n';

describe.skipIf(!realJarReady)('server_render_diagram (real jar)', () => {
  let mcp: McpWire;
  let client: McpTestClient;

  beforeAll(async () => {
    mcp = await startMcpWire();
    useRealJar(readConfigFile());
    client = await connectMcp(mcp.wire.app, MCP_KEYS.admin);
  }, 60_000);

  afterAll(async () => {
    await client.close();
    await mcp.wire.close();
  });

  const render = (format: 'png' | 'svg', source = SOURCE) =>
    client.callTool({
      name: 'server_render_diagram',
      arguments: { type: 'plantuml', source, format },
    });

  it('returns a PNG as an image result', async () => {
    const result = await render('png');
    expect(routeErrorOf(result)).toBeUndefined();
    const [block] = result.content as {
      type: string;
      mimeType?: string;
      data?: string;
    }[];
    expect(block).toMatchObject({ type: 'image', mimeType: 'image/png' });
    expect(
      Buffer.from(String(block.data), 'base64').subarray(1, 4).toString(),
    ).toBe('PNG');
  }, 60_000);

  it('returns an SVG as text', async () => {
    const result = await render('svg');
    expect(routeErrorOf(result)).toBeUndefined();
    expect(textOf(result)).toContain('<svg');
    expect(textOf(result)).toContain('OKMARK');
  }, 60_000);

  it.each([
    [
      'a local include',
      '!include /etc/hostname',
      'cannot include /etc/hostname (line 2)',
    ],
    ['a syntax error', 'foo bar baz qux', 'Syntax Error?'],
  ])(
    "answers %s as an error result with PlantUML's message",
    async (_what, line, message) => {
      for (const format of ['png', 'svg'] as const) {
        const result = await render(format, `@startuml\n${line}\n@enduml\n`);
        expect(result.isError).toBe(true);
        expect(routeErrorOf(result)).toMatchObject({
          statusCode: 400,
          code: 'SERVER_INVALID_REQUEST',
        });
        expect(routeErrorOf(result)?.message).toContain(message);
      }
    },
    60_000,
  );
});
