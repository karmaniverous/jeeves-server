/**
 * The texts jeeves-server's MCP endpoint gives MCP clients (next-mcp.md, Instructions and skill; Decision 72): the guide lists exactly the MCP tool set and names no other tool, its paths, access and errors are written for an MCP key (no admin routes, no plugin key), and the instructions name only real tools and give the upload route as the catalog declares it.
 */

import { toToolName } from '@karmaniverous/jeeves/catalog';
import { SERVER_CATALOG } from '@karmaniverous/jeeves-server-core/catalog';
import { describe, expect, it } from 'vitest';

import { SERVER_MCP_GUIDE } from './mcpGuide.js';
import { SERVER_MCP_INSTRUCTIONS } from './mcpInstructions.js';
import { MCP_TOOL_ENTRIES } from './mcpTools.js';

/** The MCP tool names, from the catalog's tool naming. */
const MCP_TOOL_NAMES = MCP_TOOL_ENTRIES.map((name) =>
  toToolName('server', SERVER_CATALOG.byName(name).name),
);

/** Every `server_*` name a text mentions, once each. */
const toolNamesIn = (text: string): string[] => [
  ...new Set(text.match(/\bserver_[a-z_]+\b/g) ?? []),
];

/** The tool names in the first column of a Markdown table. */
const tableTools = (text: string): string[] =>
  [...text.matchAll(/^\| `(server_[a-z_]+)` \|/gm)].map((m) => m[1]);

describe('the MCP guide', () => {
  it('is twenty tools, each a catalog entry', () => {
    expect(MCP_TOOL_ENTRIES).toHaveLength(20);
    expect(new Set(MCP_TOOL_NAMES).size).toBe(20);
  });

  it('lists exactly the MCP tools in its tool table, in order', () => {
    expect(tableTools(SERVER_MCP_GUIDE)).toEqual(MCP_TOOL_NAMES);
  });

  it('names no tool an MCP client lacks', () => {
    expect(
      toolNamesIn(SERVER_MCP_GUIDE).filter((t) => !MCP_TOOL_NAMES.includes(t)),
    ).toEqual([]);
  });

  it('has its own paths, access and errors, with nothing an MCP key cannot use', () => {
    for (const heading of ['## Paths and links', '## Access', '## Errors'])
      expect(SERVER_MCP_GUIDE).toContain(heading);
    for (const other of [
      '_plugin',
      '/config/apply',
      '/api/runner',
      '## Event gateway',
      '## Setup',
    ])
      expect(SERVER_MCP_GUIDE).not.toContain(other);
  });
});

describe('the MCP instructions', () => {
  it('name only MCP tools, server_guide first among them', () => {
    const named = toolNamesIn(SERVER_MCP_INSTRUCTIONS);
    expect(named.filter((t) => !MCP_TOOL_NAMES.includes(t))).toEqual([]);
    expect(named[0]).toBe('server_guide');
  });

  it('give each rule of next-mcp.md', () => {
    for (const rule of [
      'server_search',
      'server_download_link',
      'server_file_image',
      'userConfirmed: true',
      'curl -T',
    ])
      expect(SERVER_MCP_INSTRUCTIONS).toContain(rule);
  });

  it('and the guide say to write with the hash read, and re-read on 409 (Decision 78)', () => {
    for (const text of [SERVER_MCP_INSTRUCTIONS, SERVER_MCP_GUIDE]) {
      expect(text).toContain('expectedSha256');
      expect(text).toMatch(/409[^.]*read it again/);
    }
  });

  it('give the upload route as the catalog declares it', () => {
    const upload = SERVER_CATALOG.byName('fileUpload');
    const prefix = upload.path.replace('*', '');
    expect(`${upload.method} ${prefix}`).toBe('PUT /api/upload/');
    expect(SERVER_MCP_INSTRUCTIONS).toContain(`<server>${prefix}<browse path>`);
    expect(SERVER_MCP_GUIDE).toContain(`<server>${prefix}<browse path>`);
  });
});
