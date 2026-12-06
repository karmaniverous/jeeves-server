/**
 * `fileContent` with `find` through the real app (Decisions 111, 115): matching lines listed without content, case-sensitively, within a window and a page at a time with `nextStartLine`; a `find` the schema refuses; and the MCP tool `server_file_content` taking `find`, `startLine` and `lineCount`.
 */

import fs from 'node:fs';
import path from 'node:path';

import { textOf } from '@karmaniverous/jeeves/mcp/testing';
import { describe, expect, it } from 'vitest';

import { connectMcp, routeErrorOf } from './testing/mcpClient.js';
import { MCP_KEYS } from './testing/mcpWire.js';
import {
  content,
  DOC,
  usePartialReadFixture,
  wire,
} from './testing/partialReadWire.js';
import { sha256Of } from './util/fileSha256.js';

usePartialReadFixture();

describe('fileContent with find', () => {
  it('lists the matching lines without content, case-sensitively', async () => {
    const { status, body, keys } = await content('?find=beta');
    expect(status).toBe(200);
    expect(keys).not.toContain('content');
    expect(body).toMatchObject({
      type: 'markdown',
      sha256: sha256Of(DOC),
      lineStart: 1,
      lineEnd: 8,
      totalLines: 8,
      matches: [
        {
          line: 6,
          column: 22,
          text: 'see [other](edit.md) beta',
          clipped: false,
        },
        { line: 8, column: 1, text: 'beta again', clipped: false },
      ],
      totalMatches: 2,
      truncated: false,
    });
    expect(keys).not.toContain('nextStartLine');
    expect(keys).not.toContain('links');
  });

  it('searches only the window, and pages with nextStartLine', async () => {
    const windowed = await content('?find=beta&startLine=7&lineCount=2');
    expect(windowed.body).toMatchObject({
      lineStart: 7,
      lineEnd: 8,
      totalMatches: 1,
    });
    const lines = Array.from({ length: 70 }, (_v, i) => `row ${String(i + 1)}`);
    fs.writeFileSync(
      path.join(wire.mcp.wire.contentDir, 'rows.txt'),
      lines.join('\n'),
    );
    const first = await content('?find=row', 'rows.txt');
    expect(first.body).toMatchObject({
      type: 'text',
      totalMatches: 70,
      truncated: true,
      nextStartLine: 51,
    });
    const next = await content('?find=row&startLine=51', 'rows.txt');
    expect(next.body).toMatchObject({ totalMatches: 20, truncated: false });
    expect((next.body['matches'] as { line: number }[])[0].line).toBe(51);
  });

  it('refuses a find with a line break, an empty one and one over 1,000 characters', async () => {
    for (const find of ['a%0Ab', '', 'x'.repeat(1001)]) {
      const { status, body } = await content(`?find=${find}`);
      expect([status, body.code]).toEqual([400, 'FST_ERR_VALIDATION']);
    }
    expect((await content(`?find=${'x'.repeat(1000)}`)).status).toBe(200);
  });

  it("gives the MCP tool startLine, lineCount and find, with the file's sha256", async () => {
    const client = await connectMcp(wire.mcp.wire.app, MCP_KEYS.admin);
    try {
      const { tools } = await client.listTools();
      const tool = tools.find((t) => t.name === 'server_file_content');
      expect(Object.keys(tool?.inputSchema.properties ?? {}).sort()).toEqual(
        expect.arrayContaining(['find', 'lineCount', 'path', 'startLine']),
      );
      const args = { path: `${wire.mcp.wire.rootUrl.slice(1)}/big.md` };
      const found = await client.callTool({
        name: 'server_file_content',
        arguments: { ...args, find: 'Beta' },
      });
      const match = JSON.parse(textOf(found)) as {
        matches: { line: number }[];
        sha256: string;
      };
      expect([match.matches, match.sha256]).toEqual([
        [{ line: 7, column: 1, text: 'Beta', clipped: false }],
        sha256Of(DOC),
      ]);
      const range = await client.callTool({
        name: 'server_file_content',
        arguments: { ...args, startLine: match.matches[0].line, lineCount: 1 },
      });
      expect(JSON.parse(textOf(range))).toMatchObject({
        content: 'Beta\n',
        lineStart: 7,
        lineEnd: 7,
        totalLines: 8,
      });
      const past = await client.callTool({
        name: 'server_file_content',
        arguments: { ...args, startLine: 99 },
      });
      expect(routeErrorOf(past)).toMatchObject({
        statusCode: 400,
        code: 'SERVER_INVALID_REQUEST',
      });
    } finally {
      await client.close();
    }
  });
});
