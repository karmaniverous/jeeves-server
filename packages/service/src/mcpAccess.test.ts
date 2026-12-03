// @vitest-environment node
/**
 * The access matrix through `/mcp` (Decisions 38, 48, 59, 71): each tool call is checked by its route again, so a scoped insider's MCP key stays inside the insider's scopes, every MCP key stays outside the MCP fence (the config file, `mcp.scopes`), and URL credential fields sent as tool inputs (`key`, `exp`, `d`, `dirs`, `s`) are ignored, never a fallback; `k` is no tool parameter at all.
 */

import { toToolName } from '@karmaniverous/jeeves/catalog';
import { textOf } from '@karmaniverous/jeeves/mcp/testing';
import {
  computeInsiderKey,
  computePathKey,
} from '@karmaniverous/jeeves-server-core';
import { MCP_TOOL_PREFIX } from '@karmaniverous/jeeves-server-mcp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { WIRE_EMAILS, WIRE_SEEDS } from './test/wire/wireFixture.js';
import {
  browsePathOf,
  connectMcp,
  type McpTestClient,
  routeErrorOf,
} from './testing/mcpClient.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;
let admin: McpTestClient;
let scoped: McpTestClient;
let at: (rel: string) => string;

beforeAll(async () => {
  mcp = await startMcpWire();
  at = (rel) => browsePathOf(mcp.wire.rootUrl, rel);
  admin = await connectMcp(mcp.wire.app, MCP_KEYS.admin);
  scoped = await connectMcp(mcp.wire.app, MCP_KEYS.scoped);
});

afterAll(async () => {
  await admin.close();
  await scoped.close();
  await mcp.wire.close();
});

/** A tool call's route status: 200, or the error's status and code. */
async function outcome(
  client: McpTestClient,
  entry: string,
  args: Record<string, unknown>,
): Promise<string> {
  const result = await client.callTool({
    name: toToolName(MCP_TOOL_PREFIX, entry),
    arguments: args,
  });
  const error = routeErrorOf(result);
  if (!error) return '200';
  return `${String(error.statusCode)} ${String(error.code)}`;
}

const OUT = '403 SERVER_OUT_OF_SCOPE';

describe('access matrix', () => {
  it.each<[string, string, () => Record<string, unknown>, string, string]>([
    // tool, what, args, unscoped key, scoped key
    [
      'fileContent',
      'in both scopes',
      () => ({ path: at('public/shared.md') }),
      '200',
      '200',
    ],
    [
      'fileContent',
      "outside the insider's scopes",
      () => ({ path: at('doc.md') }),
      '200',
      OUT,
    ],
    [
      'fileContent',
      'an mcp.scopes path',
      () => ({ path: at('private/secret.md') }),
      OUT,
      OUT,
    ],
    [
      'fileContent',
      "the server's config file",
      () => ({ path: mcp.configUrl.slice(1) }),
      OUT,
      OUT,
    ],
    [
      'fileImage',
      "outside the insider's scopes",
      () => ({ path: at('image.png') }),
      '200',
      OUT,
    ],
    [
      'downloadLink',
      "outside the insider's scopes",
      () => ({ path: at('report.pdf') }),
      '200',
      OUT,
    ],
    [
      'linkInfo',
      "outside the insider's scopes",
      () => ({ path: at('doc.md') }),
      '200',
      OUT,
    ],
    [
      'fileWrite',
      "outside the insider's scopes",
      () => ({
        path: at('doc.md'),
        content: 'x',
        expectedSha256: '0'.repeat(64),
      }),
      '409 SERVER_CONFLICT',
      OUT,
    ],
    [
      'fileCreate',
      'an mcp.scopes path',
      () => ({ path: at('private/new.md'), content: 'x' }),
      OUT,
      OUT,
    ],
    [
      'pathDelete',
      "outside the insider's scopes",
      () => ({ path: at('data.csv'), userConfirmed: true, dryRun: true }),
      '200',
      OUT,
    ],
  ])('%s on %s', async (entry, _what, args, unscoped, scopedOutcome) => {
    expect([
      await outcome(admin, entry, args()),
      await outcome(scoped, entry, args()),
    ]).toEqual([unscoped, scopedOutcome]);
  });

  it('lists neither the fence nor what the scopes exclude', async () => {
    const names = async (client: McpTestClient) => {
      const result = await client.callTool({
        name: 'server_browse',
        arguments: { path: at('').replace(/\/$/, '') },
      });
      return (
        JSON.parse(textOf(result)) as { entries: { name: string }[] }
      ).entries.map((e) => e.name);
    };
    const all = await names(admin);
    expect(all).toContain('doc.md');
    expect(all).not.toContain('private');
    expect(await names(scoped)).toEqual(['public']);
  });

  it('reports who is calling', async () => {
    const result = await scoped.callTool({
      name: 'server_auth_status',
      arguments: {},
    });
    expect(JSON.parse(textOf(result))).toMatchObject({
      email: WIRE_EMAILS.scoped,
    });
  });
});

describe('URL credential fields as tool inputs', () => {
  it('ignores a share key a model sends as key: no fallback for the scoped key', async () => {
    const path = `${mcp.wire.rootUrl}/doc.md`;
    const key = computePathKey(WIRE_SEEDS.admin, path);
    expect(
      await outcome(scoped, 'fileContent', {
        path: at('doc.md'),
        key,
        exp: '4102444800000',
      }),
    ).toBe(OUT);
  });

  it('ignores a machine key as key, and deep-share fields, for the unscoped key', async () => {
    const key = computeInsiderKey(WIRE_SEEDS.primary);
    expect(
      await outcome(admin, 'fileContent', {
        path: mcp.configUrl.slice(1),
        key,
      }),
    ).toBe(OUT);
    expect(
      await outcome(admin, 'browse', {
        path: at('public'),
        key: 'bogus',
        d: '5',
        dirs: '1',
        s: 'bogus',
      }),
    ).toBe('200');
  });

  it('has no k parameter: a call sending one is refused before any route', async () => {
    const result = await admin.callTool({
      name: 'server_file_content',
      arguments: { path: at('public/shared.md'), k: 'x' },
    });
    expect(result.isError).toBe(true);
    expect(routeErrorOf(result)?.statusCode).toBeUndefined();
  });
});
