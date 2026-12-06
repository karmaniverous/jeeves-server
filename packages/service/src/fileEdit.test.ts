/**
 * `fileEdit` through the real app (#358; Decisions 93, 98, 106, 110, 111): ordered literal edits written through the write path, all or none; the sha precondition (409) and an MCP key's need to send it; text files only, valid UTF-8, within `files.textMaxMb`; a diff in the reply, a preview with `dryRun`; `file_edited` in the event log; access as `fileWrite` has it; and the MCP tool `server_file_edit`.
 */

import fs from 'node:fs';
import path from 'node:path';

import { textOf } from '@karmaniverous/jeeves/mcp/testing';
import { computeInsiderKey } from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { getConfig, initConfig } from './config/index.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from './test/wire/wireFixture.js';
import { connectMcp, routeErrorOf } from './testing/mcpClient.js';
import {
  jsonBody,
  MCP_KEYS,
  type McpWire,
  startMcpWire,
} from './testing/mcpWire.js';
import { sha256Of } from './util/fileSha256.js';

let mcp: McpWire;
let file: string;

const TEXT = '# Plan\r\n\r\nalpha beta\r\ngamma\r\n';

beforeAll(async () => {
  mcp = await startMcpWire();
});

afterAll(async () => {
  await mcp.wire.close();
});

beforeEach(() => {
  mcp.wire.reset();
  mcp.apply();
  file = path.join(mcp.wire.contentDir, 'edit.md');
  fs.writeFileSync(file, TEXT);
});

const SESSION = () => ({
  cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`,
});
const BEARER = { authorization: `Bearer ${MCP_KEYS.admin}` };
const url = (rel = 'edit.md') => `/api/edit-file${mcp.wire.rootUrl}/${rel}`;
const read = () => fs.readFileSync(file, 'utf8');

interface EditReply {
  code: string;
  message: string;
  path: string;
  size: number;
  sha256: string;
  diff: string;
  diffTruncated: boolean;
  dryRun: boolean;
}

/** POST an edit; status, body and the body's key order. */
async function edit(
  payload: object,
  headers: Record<string, string> = SESSION(),
  target = url(),
) {
  const res = await mcp.wire.app.inject({
    method: 'POST',
    url: target,
    headers,
    payload,
  });
  const body = jsonBody<EditReply>(res);
  return { status: res.statusCode, body, keys: Object.keys(body) };
}

/** The `file_edited` events in the log. */
async function editEvents() {
  const res = await mcp.wire.app.inject({
    url: '/api/events?limit=200',
    headers: SESSION(),
  });
  return JSON.stringify(res.json()).split('"kind":"file_edited"').slice(1);
}

describe('fileEdit', () => {
  it("applies the edits in order, in the file's line endings, and answers the diff", async () => {
    const { status, body, keys } = await edit({
      edits: [
        { oldText: 'alpha beta\ngamma', newText: 'alpha\nBETA\ngamma' },
        { oldText: 'BETA', newText: 'beta' },
      ],
      expectedSha256: sha256Of(TEXT),
    });
    const expected = '# Plan\r\n\r\nalpha\r\nbeta\r\ngamma\r\n';
    expect(status).toBe(200);
    expect(read()).toBe(expected);
    expect(keys).toEqual(['path', 'size', 'sha256', 'diff', 'diffTruncated']);
    expect(body).toEqual({
      path: `${mcp.wire.rootUrl}/edit.md`,
      size: Buffer.byteLength(expected),
      sha256: sha256Of(expected),
      diff: [
        `--- a${mcp.wire.rootUrl}/edit.md`,
        `+++ b${mcp.wire.rootUrl}/edit.md`,
        '@@ -1,4 +1,5 @@',
        ' # Plan',
        ' ',
        '-alpha beta',
        '+alpha',
        '+beta',
        ' gamma',
        '',
      ].join('\n'),
      diffTruncated: false,
    });
  });

  it('answers a sha256 the next edit can send', async () => {
    const first = await edit({ edits: [{ oldText: 'alpha', newText: 'A' }] });
    const second = await edit({
      edits: [{ oldText: 'gamma', newText: 'G' }],
      expectedSha256: first.body.sha256,
    });
    expect(second.status).toBe(200);
    expect(read()).toBe('# Plan\r\n\r\nA beta\r\nG\r\n');
  });

  it('leaves no temporary file beside the file', async () => {
    await edit({ edits: [{ oldText: 'alpha', newText: 'A' }] });
    expect(
      fs
        .readdirSync(mcp.wire.contentDir)
        .filter((n) => n.includes('jeeves-tmp')),
    ).toEqual([]);
  });

  it('writes nothing when one edit does not match, naming it and the matches', async () => {
    const { status, body } = await edit({
      edits: [
        { oldText: 'alpha', newText: 'A' },
        { oldText: 'a', newText: 'x' },
      ],
    });
    expect([status, body.code]).toEqual([400, 'SERVER_INVALID_REQUEST']);
    expect(body.message).toBe(
      'edits[1]: oldText matches 4 times, not once as count asks; nothing was written',
    );
    expect(read()).toBe(TEXT);
    expect(await editEvents()).toEqual([]);
  });

  it('refuses a stale sha256 with 409 and writes nothing', async () => {
    const { status, body } = await edit({
      edits: [{ oldText: 'alpha', newText: 'A' }],
      expectedSha256: sha256Of('something else'),
    });
    expect([status, body.code]).toEqual([409, 'SERVER_CONFLICT']);
    expect(read()).toBe(TEXT);
  });

  it('takes the sha256 in upper case', async () => {
    const { status } = await edit({
      edits: [{ oldText: 'alpha', newText: 'A' }],
      expectedSha256: sha256Of(TEXT).toUpperCase(),
    });
    expect(status).toBe(200);
  });

  it('previews with dryRun: the diff and the would-be hash, nothing written or logged', async () => {
    const { status, body, keys } = await edit({
      edits: [{ oldText: 'gamma', newText: 'delta' }],
      dryRun: true,
    });
    expect(status).toBe(200);
    expect(keys.at(-1)).toBe('dryRun');
    expect(body.dryRun).toBe(true);
    expect(body.sha256).toBe(sha256Of(TEXT.replace('gamma', 'delta')));
    expect(body.diff).toContain('-gamma\n+delta\n');
    expect(read()).toBe(TEXT);
    expect(await editEvents()).toEqual([]);
  });

  it('logs file_edited with who, the path, size, hash and number of edits, never the text', async () => {
    const { body } = await edit(
      {
        edits: [
          { oldText: 'alpha', newText: 'SECRETWORD' },
          { oldText: 'gamma', newText: 'G' },
        ],
        expectedSha256: sha256Of(TEXT),
      },
      BEARER,
    );
    const events = await editEvents();
    expect(events).toHaveLength(1);
    const logged = JSON.parse(
      `{"kind":"file_edited"${events[0].slice(0, events[0].indexOf('}') + 1)}`,
    ) as Record<string, unknown>;
    expect(logged).toMatchObject({
      kind: 'file_edited',
      actor: WIRE_EMAILS.admin,
      path: `${mcp.wire.rootUrl}/edit.md`,
      size: body.size,
      sha256: body.sha256,
      edits: 2,
    });
    expect(events[0]).not.toContain('SECRETWORD');
  });

  it('checks the hash under the file lock: of two edits over one version, one wins', async () => {
    const send = (word: string) =>
      edit({
        edits: [{ oldText: 'alpha', newText: word }],
        expectedSha256: sha256Of(TEXT),
      });
    const replies = await Promise.all([send('one'), send('two')]);
    expect(replies.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = replies.find((r) => r.status === 200);
    expect(sha256Of(read())).toBe(winner?.body.sha256);
  });

  it('keeps a byte order mark and bytes outside the edits', async () => {
    const bom = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from('a\nb  \n\tc\n'),
    ]);
    fs.writeFileSync(file, bom);
    await edit({ edits: [{ oldText: 'b  ', newText: 'B' }] });
    expect(fs.readFileSync(file)).toEqual(
      Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from('a\nB\n\tc\n'),
      ]),
    );
  });
});

describe('fileEdit refusals', () => {
  it('refuses a file that is not valid UTF-8', async () => {
    fs.writeFileSync(file, Buffer.from([0x61, 0x0a, 0xc3, 0x28, 0x0a]));
    const { status, body } = await edit({
      edits: [{ oldText: 'a', newText: 'b' }],
    });
    expect([status, body.code]).toEqual([400, 'SERVER_INVALID_REQUEST']);
    expect(body.message).toContain('not valid UTF-8');
    expect(fs.readFileSync(file)).toEqual(
      Buffer.from([0x61, 0x0a, 0xc3, 0x28, 0x0a]),
    );
  });

  it('refuses a binary file with 415, an image naming fileImage', async () => {
    const payload = { edits: [{ oldText: 'a', newText: 'b' }] };
    const bytes = Buffer.from(Array.from({ length: 256 }, (_v, i) => i));
    fs.writeFileSync(path.join(mcp.wire.contentDir, 'edit.bin'), bytes);
    const bin = await edit(payload, SESSION(), url('edit.bin'));
    expect([bin.status, bin.body.code, bin.body.message]).toEqual([
      415,
      'SERVER_UNSUPPORTED_MEDIA',
      'edit.bin is not a text file: use downloadLink to get it',
    ]);
    expect(fs.readFileSync(path.join(mcp.wire.contentDir, 'edit.bin'))).toEqual(
      bytes,
    );
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0,
    ]);
    fs.writeFileSync(path.join(mcp.wire.contentDir, 'edit.dat'), png);
    const image = await edit(payload, SESSION(), url('edit.dat'));
    expect([image.status, image.body.message]).toEqual([
      415,
      'edit.dat is an image, not text: use fileImage to see it or downloadLink to get it',
    ]);
  });

  it('refuses a file over files.textMaxMb with 413, naming the way round', async () => {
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
    const big = `${'x'.repeat(1024 * 1024)}\n`;
    fs.writeFileSync(file, big);
    const over = await edit({ edits: [{ oldText: 'x\n', newText: 'y\n' }] });
    expect([over.status, over.body.code]).toEqual([413, 'SERVER_TOO_LARGE']);
    expect(over.body.message).toContain('files.textMaxMb');
    expect(over.body.message).toContain('downloadLink');
    // Exactly at the limit is edited.
    fs.writeFileSync(file, big.slice(1));
    const at = await edit({ edits: [{ oldText: 'x\n', newText: 'y\n' }] });
    expect(at.status).toBe(200);
  });

  it.each([
    ['an empty oldText', { edits: [{ oldText: '', newText: 'x' }] }],
    ['oldText equal to newText', { edits: [{ oldText: 'a', newText: 'a' }] }],
    ['no edits', { edits: [] }],
    ['a count of zero', { edits: [{ oldText: 'a', newText: 'b', count: 0 }] }],
  ])('refuses %s with 400 before reading the file', async (_what, payload) => {
    const { status, body } = await edit(payload);
    expect([status, body.code]).toEqual([400, 'FST_ERR_VALIDATION']);
    expect(read()).toBe(TEXT);
  });

  it('answers 404 for a missing file and 400 for a folder', async () => {
    const missing = await edit(
      { edits: [{ oldText: 'a', newText: 'b' }] },
      SESSION(),
      url('nope.md'),
    );
    expect([missing.status, missing.body.code]).toEqual([
      404,
      'SERVER_NOT_FOUND',
    ]);
    fs.mkdirSync(path.join(mcp.wire.contentDir, 'editdir'));
    const folder = await edit(
      { edits: [{ oldText: 'a', newText: 'b' }] },
      SESSION(),
      url('editdir'),
    );
    expect([folder.status, folder.body.code]).toEqual([
      400,
      'SERVER_NOT_A_FILE',
    ]);
  });

  it('refuses a body over 1 MiB', async () => {
    const { status } = await edit({
      edits: [{ oldText: 'alpha', newText: 'x'.repeat(1024 * 1024) }],
    });
    expect(status).toBe(413);
    expect(read()).toBe(TEXT);
  });
});

describe('fileEdit access', () => {
  const body = { edits: [{ oldText: 'alpha', newText: 'A' }] };

  it('needs expectedSha256 from an MCP key, not from a session or machine key', async () => {
    const bare = await edit(body, BEARER);
    expect([bare.status, bare.body.code]).toEqual([
      400,
      'SERVER_INVALID_REQUEST',
    ]);
    expect(bare.body.message).toContain('expectedSha256 is required');
    expect(read()).toBe(TEXT);
    const keyed = await edit(
      body,
      {},
      `${url()}?k=${computeInsiderKey(WIRE_SEEDS.primary)}`,
    );
    expect(keyed.status).toBe(200);
  });

  it('refuses no credential (401), a share link (403) and the MCP fence (403)', async () => {
    expect((await edit(body, {})).status).toBe(401);
    const fenced = await mcp.wire.app.inject({
      method: 'POST',
      url: `/api/edit-file${mcp.configUrl}`,
      headers: BEARER,
      payload: { ...body, expectedSha256: sha256Of('x') },
    });
    expect([fenced.statusCode, jsonBody<EditReply>(fenced).code]).toEqual([
      403,
      'SERVER_OUT_OF_SCOPE',
    ]);
    const scoped = await edit(body, {
      authorization: `Bearer ${MCP_KEYS.scoped}`,
    });
    expect(scoped.status).toBe(403);
    expect(read()).toBe(TEXT);
  });

  it('edits through the MCP tool server_file_edit, with path and the same errors', async () => {
    const client = await connectMcp(mcp.wire.app, MCP_KEYS.admin);
    try {
      const args = {
        path: `${mcp.wire.rootUrl.slice(1)}/edit.md`,
        edits: [{ oldText: 'gamma', newText: 'delta' }],
      };
      const refused = await client.callTool({
        name: 'server_file_edit',
        arguments: args,
      });
      expect(routeErrorOf(refused)).toMatchObject({
        statusCode: 400,
        code: 'SERVER_INVALID_REQUEST',
      });
      const done = await client.callTool({
        name: 'server_file_edit',
        arguments: { ...args, expectedSha256: sha256Of(TEXT) },
      });
      expect(done.isError).not.toBe(true);
      const reply = JSON.parse(textOf(done)) as EditReply;
      expect(reply.diff).toContain('-gamma\n+delta\n');
      expect(read()).toBe(TEXT.replace('gamma', 'delta'));
      expect(reply.sha256).toBe(sha256Of(read()));
    } finally {
      await client.close();
    }
  });
});
