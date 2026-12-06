/**
 * `fileContent` partial reads through the real app (Decisions 101, 111, 115): `startLine` and `lineCount` return those lines with the whole file's sha256 and no rendered fields; `maxBytes` limits the lines, not the file; `find` lists matching lines and pages with `nextStartLine`; a file that isn't text is 415 and one over `files.textMaxMb` 413; a request without the new fields answers as before; and the MCP tool takes the fields.
 */

import fs from 'node:fs';
import path from 'node:path';

import { textOf } from '@karmaniverous/jeeves/mcp/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { getConfig, initConfig } from './config/index.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import { connectMcp, routeErrorOf } from './testing/mcpClient.js';
import {
  jsonBody,
  MCP_KEYS,
  type McpWire,
  startMcpWire,
} from './testing/mcpWire.js';
import { sha256Of } from './util/fileSha256.js';

let mcp: McpWire;

const DOC =
  '---\ntitle: Big\n---\n# One\r\n\r\nsee [other](edit.md) beta\nBeta\nbeta again\n';

beforeAll(async () => {
  mcp = await startMcpWire();
});

afterAll(async () => {
  await mcp.wire.close();
});

beforeEach(() => {
  mcp.wire.reset();
  mcp.apply();
  fs.writeFileSync(path.join(mcp.wire.contentDir, 'big.md'), DOC);
});

const SESSION = () => ({
  cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`,
});

type Body = Record<string, unknown> & { code?: string; message?: string };

/** GET `fileContent` for a file of the content root. */
async function content(query: string, rel = 'big.md') {
  const res = await mcp.wire.app.inject({
    url: `/api/file${mcp.wire.rootUrl}/${rel}${query}`,
    headers: SESSION(),
  });
  const body = jsonBody<Body>(res) as Body;
  return { status: res.statusCode, body, keys: Object.keys(body) };
}

describe('fileContent with startLine and lineCount', () => {
  it('returns those lines as they are, with the sha256 of the whole file', async () => {
    const { status, body, keys } = await content('?startLine=4&lineCount=3');
    expect(status).toBe(200);
    expect(body).toMatchObject({
      type: 'markdown',
      content: '# One\r\n\r\nsee [other](edit.md) beta\n',
      sha256: sha256Of(DOC),
      lineStart: 4,
      lineEnd: 6,
      totalLines: 8,
      fileName: 'big.md',
    });
    // Source only: nothing rendered, no link list, no match fields.
    for (const absent of ['html', 'headings', 'links', 'matches', 'mtime'])
      expect(keys).not.toContain(absent);
  });

  it('never renders, with or without raw, and sends no links even when asked', async () => {
    const plain = await content('?startLine=1&lineCount=2');
    const raw = await content('?startLine=1&lineCount=2&raw=1&links=1');
    expect(raw.body).toEqual(plain.body);
    expect(plain.body['content']).toBe('---\ntitle: Big\n');
  });

  it('reads to the end without lineCount, and from line 1 without startLine', async () => {
    expect((await content('?startLine=7')).body).toMatchObject({
      content: 'Beta\nbeta again\n',
      lineStart: 7,
      lineEnd: 8,
    });
    expect((await content('?lineCount=1')).body).toMatchObject({
      content: '---\n',
      lineStart: 1,
      lineEnd: 1,
    });
  });

  it('refuses a startLine past the end with 400', async () => {
    const { status, body } = await content('?startLine=9');
    expect([status, body.code, body.message]).toEqual([
      400,
      'SERVER_INVALID_REQUEST',
      'startLine 9 is past the end of the file, which has 8 lines',
    ]);
  });

  it.each(['startLine=0', 'lineCount=0', 'startLine=x', 'lineCount=1.5'])(
    'refuses %s with 400',
    async (query) => {
      const { status, body } = await content(`?${query}`);
      expect([status, body.code]).toEqual([400, 'FST_ERR_VALIDATION']);
    },
  );

  it('limits the lines by maxBytes, not the file', async () => {
    // The file is over maxBytes whole, the lines asked for are not.
    const whole = await content('?maxBytes=20&raw=1');
    expect([whole.status, whole.body.code]).toEqual([413, 'SERVER_TOO_LARGE']);
    const part = await content('?maxBytes=20&startLine=7&lineCount=2');
    expect([part.status, part.body['content']]).toEqual([
      200,
      'Beta\nbeta again\n',
    ]);
    const over = await content('?maxBytes=20&startLine=4&lineCount=4');
    expect([over.status, over.body.code, over.body.message]).toEqual([
      413,
      'SERVER_TOO_LARGE',
      'Lines 4-7 of big.md are 40 bytes, over maxBytes (20): ask for fewer lines with lineCount, or use downloadLink to get the file',
    ]);
  });

  it('says a single line over maxBytes cannot be read in pieces', async () => {
    const { status, body } = await content(
      '?maxBytes=20&startLine=6&lineCount=1',
    );
    expect([status, body.message]).toEqual([
      413,
      "Line 6 of big.md is 26 bytes, over maxBytes (20), and a line can't be read in pieces: use downloadLink to get the file",
    ]);
  });

  it('takes a range exactly at maxBytes', async () => {
    const { status } = await content('?maxBytes=16&startLine=7&lineCount=2');
    expect(status).toBe(200);
    expect((await content('?maxBytes=15&startLine=7&lineCount=2')).status).toBe(
      413,
    );
  });
});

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
      path.join(mcp.wire.contentDir, 'rows.txt'),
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
});

describe('fileContent partial reads: what they refuse and leave alone', () => {
  it('answers a request without the new fields as before', async () => {
    const { body, keys } = await content('?raw=1');
    expect(body['content']).toBe(DOC);
    for (const absent of ['lineStart', 'lineEnd', 'totalLines', 'matches'])
      expect(keys).not.toContain(absent);
  });

  it('refuses a file that is not text with 415, whatever binary says', async () => {
    fs.writeFileSync(
      path.join(mcp.wire.contentDir, 'blob.bin'),
      Buffer.from(Array.from({ length: 256 }, (_v, i) => i)),
    );
    for (const query of ['?startLine=1', '?find=a', '?lineCount=1']) {
      const { status, body } = await content(query, 'blob.bin');
      expect([status, body.code]).toEqual([415, 'SERVER_UNSUPPORTED_MEDIA']);
    }
    // Without them it is still described, as in 3.17.
    expect((await content('', 'blob.bin')).body['type']).toBe('binary');
  });

  it('refuses a file over files.textMaxMb with 413, and reads one at the limit', async () => {
    const configPath = getConfig().configPath;
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<
      string,
      unknown
    >;
    fs.writeFileSync(
      configPath,
      JSON.stringify({ ...config, files: { textMaxMb: 1 } }),
    );
    initConfig(configPath);
    const file = path.join(mcp.wire.contentDir, 'huge.txt');
    fs.writeFileSync(file, `${'x'.repeat(1024 * 1024)}\n`);
    for (const query of ['?startLine=1&lineCount=1', '?find=x']) {
      const { status, body } = await content(query, 'huge.txt');
      expect([status, body.code]).toEqual([413, 'SERVER_TOO_LARGE']);
      expect(body.message).toBe(
        'huge.txt is 1048577 bytes, over the 1 MiB limit for reading parts of a file or editing it (files.textMaxMb): use downloadLink to get it, and upload a replacement to change it',
      );
    }
    fs.writeFileSync(file, `${'x'.repeat(1024 * 1024 - 1)}\n`);
    expect((await content('?find=x', 'huge.txt')).status).toBe(200);
  });

  it('needs a credential, as every read of the file does', async () => {
    const anonymous = await mcp.wire.app.inject({
      url: `/api/file${mcp.wire.rootUrl}/big.md?startLine=1`,
    });
    expect(anonymous.statusCode).toBe(401);
  });

  it("gives the MCP tool startLine, lineCount and find, with the file's sha256", async () => {
    const client = await connectMcp(mcp.wire.app, MCP_KEYS.admin);
    try {
      const { tools } = await client.listTools();
      const tool = tools.find((t) => t.name === 'server_file_content');
      expect(Object.keys(tool?.inputSchema.properties ?? {}).sort()).toEqual(
        expect.arrayContaining(['find', 'lineCount', 'path', 'startLine']),
      );
      const args = { path: `${mcp.wire.rootUrl.slice(1)}/big.md` };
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
