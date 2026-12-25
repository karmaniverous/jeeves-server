/**
 * Every path input accepts one leading `/` (T30, #351 finding 22): the
 * server's own replies write paths that way (an upload's `created`, the
 * operation previews, the dialogs) and a model copies them back. Before
 * T30 `server_browse` accepted `/d/…` while the file tools answered 403
 * `SERVER_OUT_OF_SCOPE`, which read as a broken scope rule. A path that still
 * can't be parsed is 400 `SERVER_INVALID_PATH`, never a scope error.
 */

import fs from 'node:fs';
import path from 'node:path';

import { toToolName } from '@karmaniverous/jeeves/catalog';
import { textOf } from '@karmaniverous/jeeves/mcp/testing';
import { MCP_TOOL_PREFIX } from '@karmaniverous/jeeves-server-mcp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  browsePathOf,
  connectMcp,
  type McpTestClient,
  routeErrorOf,
} from './testing/mcpClient.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;
let client: McpTestClient;
let at: (rel: string) => string;

beforeAll(async () => {
  mcp = await startMcpWire();
  at = (rel) => browsePathOf(mcp.wire.rootUrl, rel);
  // A scoped insider's key: an unscoped one's scope matches `//…` too, so
  // only a scoped key showed the 403 T22 met.
  client = await connectMcp(mcp.wire.app, MCP_KEYS.scoped);
});

beforeEach(() => {
  mcp.wire.reset();
  mcp.apply();
  fs.copyFileSync(
    path.join(mcp.wire.contentDir, 'image.png'),
    path.join(mcp.wire.contentDir, 'public', 'image.png'),
  );
});

afterAll(async () => {
  await client.close();
  await mcp.wire.close();
});

/** Call a tool by entry name. */
const call = (entry: string, args: Record<string, unknown>) =>
  client.callTool({
    name: toToolName(MCP_TOOL_PREFIX, entry),
    arguments: args,
  });

describe('a leading / on a path, through /mcp', () => {
  it.each([
    ['fileContent', 'public/shared.md'],
    ['linkInfo', 'public/shared.md'],
    ['browse', 'public'],
  ])('%s answers /path exactly as it answers path', async (entry, rel) => {
    const plain = await call(entry, { path: at(rel) });
    const slashed = await call(entry, { path: `/${at(rel)}` });
    expect(routeErrorOf(plain)).toBeUndefined();
    expect(textOf(slashed)).toBe(textOf(plain));
  });

  it.each([
    ['fileImage', 'public/image.png'],
    ['downloadLink', 'public/shared.md'],
  ])('%s answers /path as it answers path', async (entry, rel) => {
    expect(routeErrorOf(await call(entry, { path: at(rel) }))).toBeUndefined();
    const slashed = await call(entry, { path: `/${at(rel)}` });
    expect(routeErrorOf(slashed)).toBeUndefined();
  });

  it('fileWrite takes /path', async () => {
    const read = JSON.parse(
      textOf(await call('fileContent', { path: `/${at('public/shared.md')}` })),
    ) as { sha256: string };
    const write = await call('fileWrite', {
      path: `/${at('public/shared.md')}`,
      content: 'changed',
      expectedSha256: read.sha256,
    });
    expect(routeErrorOf(write)).toBeUndefined();
  });

  it('answers a path that still starts with / with 400, never 403', async () => {
    const result = await call('fileContent', {
      path: `//${at('public/shared.md')}`,
    });
    expect(routeErrorOf(result)).toMatchObject({
      statusCode: 400,
      code: 'SERVER_INVALID_PATH',
    });
  });

  it('body paths take one leading / and refuse a second (400)', async () => {
    const copy = (destination: string, name: string) =>
      call('pathCopy', { path: at('public/shared.md'), destination, name });
    expect(
      routeErrorOf(await copy(`/${at('public')}`, 'one.md')),
    ).toBeUndefined();
    expect(
      routeErrorOf(await copy(`//${at('public')}`, 'two.md')),
    ).toMatchObject({
      statusCode: 400,
      code: 'SERVER_INVALID_PATH',
    });
    const render = await call('renderDiagram', {
      type: 'plantuml',
      path: `//${at('public/flow.puml')}`,
    });
    expect(routeErrorOf(render)).toMatchObject({
      statusCode: 400,
      code: 'SERVER_INVALID_PATH',
    });
  });
});
