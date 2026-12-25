// @vitest-environment node
/**
 * `fileUpload` through the real app over real HTTP (Decisions 43, 46, 48): an MCP key uploads with `curl -T`'s headers (no `Content-Type`), a session with `application/octet-stream`, and a chunked body works; another media type is 415; an existing path is 409; a share credential, a path out of scope and the server's own config are refused as for `fileCreate`. The size limits are in `fileUploadLimits.test.ts`.
 */

import fs from 'node:fs';
import path from 'node:path';

import { computePathKey } from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from './test/wire/wireFixture.js';
import { MCP_KEYS } from './testing/mcpWire.js';
import {
  ADMIN_MCP,
  startUploadHttp,
  type UploadHttp,
} from './testing/uploadHttp.js';

let u: UploadHttp;
let root: string;

beforeAll(async () => {
  u = await startUploadHttp();
  root = u.root;
});

beforeEach(() => {
  u.mcp.wire.reset();
  u.mcp.apply();
});

afterAll(async () => {
  await u.mcp.wire.close();
});

const SCOPED_MCP = { authorization: `Bearer ${MCP_KEYS.scoped}` };
const BYTES = Buffer.from([0, 1, 2, 255, 10, 13]);

describe('fileUpload over HTTP', () => {
  it('takes an MCP key with curl -T headers (no Content-Type)', async () => {
    const res = await u.put(
      `/api/upload${root}/up.bin`,
      { ...ADMIN_MCP, 'content-length': String(BYTES.length) },
      BYTES,
    );
    expect(res).toMatchObject({
      status: 200,
      body: { created: `${root}/up.bin`, size: BYTES.length },
    });
    expect(u.onDisk(`${root}/up.bin`).equals(BYTES)).toBe(true);
  });

  it('takes a session with application/octet-stream', async () => {
    const cookie = `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`;
    const res = await u.put(
      `/api/upload${root}/session.bin`,
      { cookie, 'content-type': 'application/octet-stream' },
      BYTES,
    );
    expect(res.status).toBe(200);
    expect(u.onDisk(`${root}/session.bin`).equals(BYTES)).toBe(true);
  });

  it('takes a chunked body, which declares no length', async () => {
    const res = await u.put(`/api/upload${root}/chunked.bin`, ADMIN_MCP, [
      Buffer.from('ab'),
      Buffer.from('cd'),
    ]);
    expect(res).toMatchObject({ status: 200, body: { size: 4 } });
    expect(u.onDisk(`${root}/chunked.bin`).toString()).toBe('abcd');
  });

  it('refuses another media type (415)', async () => {
    const res = await u.put(
      `/api/upload${root}/up.json`,
      { ...ADMIN_MCP, 'content-type': 'application/json' },
      Buffer.from('{}'),
    );
    expect(res.status).toBe(415);
    expect(fs.existsSync(path.join(u.mcp.wire.dir, 'up.json'))).toBe(false);
  });

  it('never overwrites (409)', async () => {
    await u.put(`/api/upload${root}/once.bin`, ADMIN_MCP, BYTES);
    const res = await u.put(
      `/api/upload${root}/once.bin`,
      ADMIN_MCP,
      Buffer.from('new'),
    );
    expect([res.status, res.code]).toEqual([409, 'SERVER_CONFLICT']);
    expect(u.onDisk(`${root}/once.bin`).equals(BYTES)).toBe(true);
  });
});

describe('fileUpload refusals', () => {
  it('refuses a share credential (403 SERVER_INSIDER_REQUIRED)', async () => {
    const k = computePathKey(WIRE_SEEDS.admin, `${root}/shared.bin`);
    const res = await u.put(`/api/upload${root}/shared.bin?k=${k}`, {}, BYTES);
    expect([res.status, res.code]).toEqual([403, 'SERVER_INSIDER_REQUIRED']);
  });

  it('takes a scoped MCP key only within its scopes (403 outside)', async () => {
    expect(
      (await u.put(`/api/upload${root}/public/in.bin`, SCOPED_MCP, BYTES))
        .status,
    ).toBe(200);
    const res = await u.put(`/api/upload${root}/scoped.bin`, SCOPED_MCP, BYTES);
    expect([res.status, res.code]).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
  });

  it("never creates over the server's config file (403), for an unscoped insider's MCP key", async () => {
    const res = await u.put(`/api/upload${u.mcp.configUrl}`, ADMIN_MCP, BYTES);
    expect([res.status, res.code]).toEqual([403, 'SERVER_FORBIDDEN']);
  });
});
