// @vitest-environment node
/**
 * Every `/mcp` tool through a real MCP client (`@karmaniverous/jeeves/mcp/testing`) on the wire app with an unscoped insider's MCP key: the tool list is `MCP_TOOL_ENTRIES` (no `fileMutate`), each tool reaches its route and maps its reply (JSON, raw Markdown, an image result), and route errors come back as error results with the route's status and code.
 */

import { toToolName } from '@karmaniverous/jeeves/catalog';
import { textOf } from '@karmaniverous/jeeves/mcp/testing';
import {
  MCP_TOOL_ENTRIES,
  MCP_TOOL_PREFIX,
} from '@karmaniverous/jeeves-server-mcp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { WIRE_CORPUS, WIRE_EMAILS } from './test/wire/wireFixture.js';
import {
  bearer,
  browsePathOf,
  connectMcp,
  type McpTestClient,
  routeErrorOf,
  type ToolResult,
} from './testing/mcpClient.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;
let client: McpTestClient;
let at: (rel: string) => string;

beforeAll(async () => {
  mcp = await startMcpWire();
  at = (rel) => browsePathOf(mcp.wire.rootUrl, rel);
  client = await connectMcp(mcp.wire.app, MCP_KEYS.admin);
});

beforeEach(() => {
  mcp.wire.reset();
  mcp.apply();
});

afterAll(async () => {
  await client.close();
  await mcp.wire.close();
});

/** Call a tool by entry name. */
const call = (entry: string, args: Record<string, unknown> = {}) =>
  client.callTool({
    name: toToolName(MCP_TOOL_PREFIX, entry),
    arguments: args,
  });

/** A successful call's JSON reply. */
function jsonOf(result: ToolResult): Record<string, unknown> {
  expect(routeErrorOf(result)).toBeUndefined();
  return JSON.parse(textOf(result)) as Record<string, unknown>;
}

/** A successful call's JSON reply, as a listing. */
const entriesOf = (result: ToolResult): string[] =>
  (jsonOf(result)['entries'] as { name: string }[]).map((e) => e.name);

describe('tool list', () => {
  it('offers exactly MCP_TOOL_ENTRIES, never fileMutate', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      MCP_TOOL_ENTRIES.map((e) => toToolName(MCP_TOOL_PREFIX, e)).sort(),
    );
    expect(tools).toHaveLength(22);
  });

  it("hides fileContent's fixed fields and names every * path parameter path", async () => {
    const { tools } = await client.listTools();
    const props = (name: string) =>
      Object.keys(
        tools.find((t) => t.name === name)?.inputSchema.properties ?? {},
      );
    const fileContent = props('server_file_content');
    for (const fixed of ['raw', 'binary', 'links', 'maxBytes'])
      expect(fileContent).not.toContain(fixed);
    expect(fileContent).toContain('path');
    expect(props('server_browse')).toContain('limit');
    expect(props('server_browse')).not.toContain('*');
  });
});

describe('each tool reaches its route', () => {
  it('status, authStatus, drives', async () => {
    expect(jsonOf(await call('status'))).toHaveProperty('version');
    expect(jsonOf(await call('authStatus'))).toMatchObject({
      email: WIRE_EMAILS.admin,
    });
    const drives = await call('drives');
    expect(routeErrorOf(drives)).toBeUndefined();
    expect(JSON.parse(textOf(drives))).not.toHaveLength(0);
  });

  it('guide: the raw Markdown the route serves', async () => {
    const route = await mcp.wire.app.inject({
      url: '/api/guide',
      headers: bearer(MCP_KEYS.admin),
    });
    expect(textOf(await call('guide'))).toBe(route.body);
  });

  it('browse, linkInfo, resolvePath', async () => {
    expect(entriesOf(await call('browse', { path: at('public') }))).toContain(
      'shared.md',
    );
    expect(
      jsonOf(await call('linkInfo', { path: at('public/shared.md') })),
    ).toHaveProperty('rawUrl');
    expect(
      jsonOf(
        await call('resolvePath', {
          fsPath: `${mcp.wire.contentDir}/public/shared.md`,
        }),
      )['browsePath'],
    ).toContain('public/shared.md');
  });

  it('fileContent: source text with its hash and links, never rendered', async () => {
    const doc = jsonOf(await call('fileContent', { path: at('doc.md') }));
    expect(doc['content']).toBe(WIRE_CORPUS['doc.md']);
    expect(doc['sha256']).toMatch(/^[0-9a-f]{64}$/);
    expect(doc['links']).toContainEqual(
      expect.objectContaining({ href: 'sub%20dir/inner.md' }),
    );
    expect(doc).not.toHaveProperty('html');
  });

  it('fileImage: an image result with the real type and bytes', async () => {
    const result = await call('fileImage', { path: at('image.png') });
    expect(result.isError).not.toBe(true);
    expect(result.content).toEqual([
      {
        type: 'image',
        mimeType: 'image/png',
        data: (WIRE_CORPUS['image.png'] as Buffer).toString('base64'),
      },
    ]);
  });

  it('downloadLink', async () => {
    expect(
      jsonOf(await call('downloadLink', { path: at('report.pdf') }))['url'],
    ).toContain('download=1');
  });

  it('renderDiagram: reaches the route (no jar configured here: 501)', async () => {
    expect(
      routeErrorOf(
        await call('renderDiagram', { type: 'plantuml', source: 'A -> B' }),
      ),
    ).toMatchObject({ statusCode: 501, code: 'SERVER_NOT_CONFIGURED' });
  });

  it('search and searchFacets: reach the route (no watcher here: 502)', async () => {
    for (const [entry, args] of [
      ['search', { query: 'shared' }],
      ['searchFacets', {}],
    ] as const)
      expect(routeErrorOf(await call(entry, args))).toMatchObject({
        statusCode: 502,
        code: 'SERVER_WATCHER_UNAVAILABLE',
      });
  });

  it('fileWrite over the version read, then fileCreate', async () => {
    const path = at('public/shared.md');
    const { sha256 } = jsonOf(await call('fileContent', { path }));
    expect(
      jsonOf(
        await call('fileWrite', {
          path,
          content: '# Changed\n',
          expectedSha256: sha256,
        }),
      ),
    ).toHaveProperty('sha256');
    const created = jsonOf(
      await call('fileCreate', { path: at('new.md'), content: 'x' }),
    );
    expect(created['created']).toContain('new.md');
    expect(created['size']).toBe(1);
  });

  it('directoryCreate, pathCopy, pathMove, pathRename, pathDelete', async () => {
    jsonOf(await call('directoryCreate', { path: at('made') }));
    jsonOf(
      await call('pathCopy', {
        path: at('public/shared.md'),
        destination: at('made'),
      }),
    );
    jsonOf(
      await call('pathMove', {
        path: at('made/shared.md'),
        destination: at('public/deeper'),
        userConfirmed: true,
      }),
    );
    jsonOf(
      await call('pathRename', {
        path: at('public/deeper/shared.md'),
        name: 'renamed.md',
        userConfirmed: true,
      }),
    );
    jsonOf(
      await call('pathDelete', {
        path: at('public/deeper/renamed.md'),
        userConfirmed: true,
      }),
    );
    expect(
      entriesOf(await call('browse', { path: at('public/deeper') })),
    ).toEqual(['leaf.md']);
  });
});

describe('error results', () => {
  it('fileContent refuses a file it cannot return as text (415), naming the tool to use', async () => {
    // Over HTTP without binary=refuse the same file is a 200 `type: 'image'`.
    expect(
      routeErrorOf(await call('fileContent', { path: at('image.png') })),
    ).toMatchObject({ statusCode: 415, code: 'SERVER_UNSUPPORTED_MEDIA' });
    expect(
      routeErrorOf(await call('fileContent', { path: at('image.png') }))
        ?.message,
    ).toContain('fileImage');
  });

  it('a destructive call without userConfirmed is 428 and changes nothing', async () => {
    expect(
      routeErrorOf(await call('pathDelete', { path: at('public/shared.md') })),
    ).toMatchObject({
      statusCode: 428,
      code: 'SERVER_CONFIRMATION_REQUIRED',
    });
    expect(
      jsonOf(await call('fileContent', { path: at('public/shared.md') })),
    ).toMatchObject({ content: '# Shared\n' });
  });

  it('fileWrite without expectedSha256 is 400 for an MCP key', async () => {
    expect(
      routeErrorOf(
        await call('fileWrite', { path: at('public/shared.md'), content: 'x' }),
      ),
    ).toMatchObject({ statusCode: 400, code: 'SERVER_INVALID_REQUEST' });
  });

  it('a missing path is 404', async () => {
    expect(
      routeErrorOf(await call('fileContent', { path: at('nope.md') })),
    ).toMatchObject({ statusCode: 404, code: 'SERVER_NOT_FOUND' });
  });
});
