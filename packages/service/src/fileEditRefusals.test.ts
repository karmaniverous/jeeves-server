/**
 * What `fileEdit` refuses, through the real app (Decisions 48, 78, 106, 111): a file that isn't valid UTF-8 (400), isn't text (415) or is over `files.textMaxMb` (413); a body the schema refuses or over 1 MiB; a missing file and a folder; an MCP key without `expectedSha256`; no credential, a share link, the MCP fence and a key out of scope; and the MCP tool `server_file_edit` with the same errors.
 */

import fs from 'node:fs';
import path from 'node:path';

import { textOf } from '@karmaniverous/jeeves/mcp/testing';
import {
  computeInsiderKey,
  computePathKey,
} from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import { getConfig, initConfig } from './config/index.js';
import { WIRE_SEEDS } from './test/wire/wireFixture.js';
import {
  edit,
  type EditReply,
  read,
  TEXT,
  url,
  useEditFixture,
  wire,
} from './testing/fileEditWire.js';
import { connectMcp, routeErrorOf } from './testing/mcpClient.js';
import { MCP_KEYS } from './testing/mcpWire.js';
import { ADMIN_BEARER, adminSession } from './testing/wireCalls.js';
import { sha256Of } from './util/fileSha256.js';

useEditFixture();

describe('fileEdit refusals', () => {
  it('refuses a file that is not valid UTF-8', async () => {
    fs.writeFileSync(wire.file, Buffer.from([0x61, 0x0a, 0xc3, 0x28, 0x0a]));
    const { status, body } = await edit({
      edits: [{ oldText: 'a', newText: 'b' }],
    });
    expect([status, body.code]).toEqual([400, 'SERVER_INVALID_REQUEST']);
    expect(body.message).toContain('not valid UTF-8');
    expect(fs.readFileSync(wire.file)).toEqual(
      Buffer.from([0x61, 0x0a, 0xc3, 0x28, 0x0a]),
    );
  });

  it('refuses a binary file with 415, an image naming fileImage', async () => {
    const payload = { edits: [{ oldText: 'a', newText: 'b' }] };
    const bytes = Buffer.from(Array.from({ length: 256 }, (_v, i) => i));
    fs.writeFileSync(path.join(wire.mcp.wire.contentDir, 'edit.bin'), bytes);
    const bin = await edit(payload, adminSession(), url('edit.bin'));
    expect([bin.status, bin.body.code, bin.body.message]).toEqual([
      415,
      'SERVER_UNSUPPORTED_MEDIA',
      'edit.bin is not a text file: use downloadLink to get it',
    ]);
    expect(
      fs.readFileSync(path.join(wire.mcp.wire.contentDir, 'edit.bin')),
    ).toEqual(bytes);
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0,
    ]);
    fs.writeFileSync(path.join(wire.mcp.wire.contentDir, 'edit.dat'), png);
    const image = await edit(payload, adminSession(), url('edit.dat'));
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
    fs.writeFileSync(wire.file, big);
    const over = await edit({ edits: [{ oldText: 'x\n', newText: 'y\n' }] });
    expect([over.status, over.body.code]).toEqual([413, 'SERVER_TOO_LARGE']);
    expect(over.body.message).toContain('files.textMaxMb');
    expect(over.body.message).toContain('downloadLink');
    // Exactly at the limit is edited.
    fs.writeFileSync(wire.file, big.slice(1));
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
      adminSession(),
      url('nope.md'),
    );
    expect([missing.status, missing.body.code]).toEqual([
      404,
      'SERVER_NOT_FOUND',
    ]);
    fs.mkdirSync(path.join(wire.mcp.wire.contentDir, 'editdir'));
    const folder = await edit(
      { edits: [{ oldText: 'a', newText: 'b' }] },
      adminSession(),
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
    const bare = await edit(body, ADMIN_BEARER);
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

  it('refuses a share link for the file with 403 SERVER_INSIDER_REQUIRED', async () => {
    const k = computePathKey(
      WIRE_SEEDS.admin,
      `${wire.mcp.wire.rootUrl}/edit.md`,
    );
    const shared = await edit(body, {}, `${url()}?k=${k}`);
    expect([shared.status, shared.body.code]).toEqual([
      403,
      'SERVER_INSIDER_REQUIRED',
    ]);
    expect(read()).toBe(TEXT);
  });

  it('refuses no credential (401), the MCP fence and a scoped key out of scope (403)', async () => {
    expect((await edit(body, {})).status).toBe(401);
    const fenced = await wire.mcp.wire.app.inject({
      method: 'POST',
      url: `/api/edit-file${wire.mcp.configUrl}`,
      headers: ADMIN_BEARER,
      payload: { ...body, expectedSha256: sha256Of('x') },
    });
    expect([fenced.statusCode, fenced.json<{ code: string }>().code]).toEqual([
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
    const client = await connectMcp(wire.mcp.wire.app, MCP_KEYS.admin);
    try {
      const args = {
        path: `${wire.mcp.wire.rootUrl.slice(1)}/edit.md`,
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
