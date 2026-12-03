/**
 * Write only what you read, through the real access hook (Decision 78): `fileContent` answers the hash of the file's bytes; `fileWrite` with that hash writes and answers the new hash, with a stale one answers 409 and writes nothing; an MCP key must send it (400 naming the field), while a session or machine key may leave it out and write as before; `fileCreate`'s hash is the one `fileContent` then answers.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { computeInsiderKey } from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from './test/wire/wireFixture.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;
let root: string;

beforeAll(async () => {
  mcp = await startMcpWire();
  root = mcp.wire.rootUrl;
});

beforeEach(() => {
  mcp.wire.reset();
  mcp.apply();
});

afterAll(async () => {
  await mcp.wire.close();
});

const ADMIN_MCP = { authorization: `Bearer ${MCP_KEYS.admin}` };
const SESSION = () => ({
  cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`,
});
const hash = (bytes: Buffer | string) =>
  crypto.createHash('sha256').update(bytes).digest('hex');
const onDisk = (rel: string) =>
  fs.readFileSync(path.join(mcp.wire.contentDir, rel));

/** Inject a request: status and JSON body. */
async function call(
  method: 'GET' | 'PUT' | 'POST',
  url: string,
  headers: Record<string, string>,
  payload?: object,
) {
  const res = await mcp.wire.app.inject({ method, url, headers, payload });
  return {
    status: res.statusCode,
    body: res.json<{ sha256?: string; code?: string; message?: string }>(),
  };
}

const read = (rel: string, query = 'raw=1') =>
  call('GET', `/api/file${root}/${rel}?${query}`, ADMIN_MCP);
const write = (
  rel: string,
  headers: Record<string, string>,
  payload: { content: string; expectedSha256?: string },
) => call('PUT', `/api/file${root}/${rel}`, headers, payload);

describe('fileContent sha256', () => {
  it.each([
    ['doc.md', 'raw=1'],
    ['doc.md', ''],
    ['crlf.md', 'raw=1'],
    ['flow.mmd', 'raw=1'],
    ['icon.svg', ''],
    ['icon.svg', 'raw=1'],
    ['data.csv', ''],
    ['large.txt', 'raw=1'],
  ])('is the hash of the bytes of %s (%s)', async (rel, query) => {
    expect((await read(rel, query)).body.sha256).toBe(hash(onDisk(rel)));
  });

  it('is left out of a reply without content', async () => {
    expect((await read('data.bin')).body).not.toHaveProperty('sha256');
  });
});

describe('fileWrite expectedSha256', () => {
  it('writes over the version read and answers the new hash, which the next read matches', async () => {
    const { sha256 } = (await read('doc.md')).body;
    const res = await write('doc.md', ADMIN_MCP, {
      content: '# New\n',
      expectedSha256: sha256,
    });
    expect(res.status).toBe(200);
    expect(res.body.sha256).toBe(hash('# New\n'));
    expect((await read('doc.md')).body.sha256).toBe(res.body.sha256);
  });

  it('answers 409 and writes nothing when the file changed since it was read', async () => {
    const { sha256 } = (await read('doc.md')).body;
    fs.appendFileSync(path.join(mcp.wire.contentDir, 'doc.md'), 'theirs\n');
    const before = onDisk('doc.md');
    for (const headers of [ADMIN_MCP, SESSION()]) {
      const res = await write('doc.md', headers, {
        content: 'mine\n',
        expectedSha256: sha256,
      });
      expect([res.status, res.body.code]).toEqual([409, 'SERVER_CONFLICT']);
      expect(res.body.message).toContain('read it again');
    }
    expect(onDisk('doc.md').equals(before)).toBe(true);
  });

  it('is required with an MCP key (400 naming it), and nothing is written', async () => {
    const before = onDisk('doc.md');
    const res = await write('doc.md', ADMIN_MCP, { content: 'mine\n' });
    expect([res.status, res.body.code]).toEqual([
      400,
      'SERVER_INVALID_REQUEST',
    ]);
    expect(res.body.message).toContain('expectedSha256');
    expect(onDisk('doc.md').equals(before)).toBe(true);
  });

  it('may be left out by a session or a machine key, which write as before', async () => {
    const k = computeInsiderKey(WIRE_SEEDS.primary);
    expect(
      (await write('doc.md', SESSION(), { content: 'session\n' })).status,
    ).toBe(200);
    expect(
      (await write(`doc.md?k=${k}`, {}, { content: 'machine\n' })).status,
    ).toBe(200);
    expect(onDisk('doc.md').toString()).toBe('machine\n');
  });
});

it("answers fileCreate's hash as fileContent's", async () => {
  const created = await call(
    'POST',
    `/api/create-file${root}/new.md`,
    ADMIN_MCP,
    { content: '# Created\n' },
  );
  expect(created.body.sha256).toBe((await read('new.md')).body.sha256);
});
