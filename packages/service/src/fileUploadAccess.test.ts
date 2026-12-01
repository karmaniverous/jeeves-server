// @vitest-environment node
/**
 * `fileUpload` through the real app over real HTTP (Decisions 43, 46, 48, 53): an MCP key uploads with `curl -T`'s headers (no `Content-Type`), a session with `application/octet-stream`; an unauthenticated upload and one declaring more than `files.uploadMaxMb` are refused before a byte of the body is sent; another media type is 415; a share credential, a scope and the MCP fence are refused as for `fileCreate`.
 */

import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

import { computePathKey } from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { getConfig, initConfig } from './config/index.js';
import { fsPathOf } from './routes/api/routePath.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from './test/wire/wireFixture.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';
import { getRoots } from './util/platform.js';

let mcp: McpWire;
let root: string;
let port: number;

beforeAll(async () => {
  mcp = await startMcpWire();
  root = mcp.wire.rootUrl;
  await mcp.wire.app.listen({ port: 0, host: '127.0.0.1' });
  port = (mcp.wire.app.server.address() as AddressInfo).port;
});

beforeEach(() => {
  mcp.wire.reset();
  mcp.apply();
});

afterAll(async () => {
  await mcp.wire.close();
});

const ADMIN_MCP = { authorization: `Bearer ${MCP_KEYS.admin}` };
const SCOPED_MCP = { authorization: `Bearer ${MCP_KEYS.scoped}` };
const MiB = 1024 * 1024;

/** A reply: status, error code and parsed body. */
interface Reply {
  status: number;
  code?: string;
  body: Record<string, unknown>;
}

/**
 * PUT an upload over HTTP. With `bytes` the body is sent after the
 * headers; without it only the headers go, so a reply proves the server
 * answered without reading a body.
 *
 * @param url - The URL path.
 * @param headers - The headers.
 * @param bytes - The body (chunks are sent chunked, with no length), or
 *   none.
 * @returns The reply.
 */
function put(
  url: string,
  headers: Record<string, string>,
  bytes?: Buffer | Buffer[],
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, method: 'PUT', path: url, headers },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const body = JSON.parse(
            Buffer.concat(chunks).toString('utf8'),
          ) as Record<string, unknown>;
          resolve({
            status: res.statusCode ?? 0,
            code: body.code as string | undefined,
            body,
          });
          req.destroy();
        });
      },
    );
    req.on('error', reject);
    if (Array.isArray(bytes)) {
      for (const chunk of bytes) req.write(chunk);
      req.end();
    } else if (bytes) req.end(bytes);
    else req.flushHeaders();
  });
}

/**
 * The status the server answers within 300 ms to a request whose body is
 * never finished: only the headers go, or with `start` the start of a
 * chunked body. The request is then cut off.
 *
 * @param url - The URL path.
 * @param headers - The headers.
 * @param start - The start of the body, or none.
 * @returns The status, or null when the server waited for the rest.
 */
function answerBeforeBodyEnds(
  url: string,
  headers: Record<string, string>,
  start?: Buffer,
): Promise<number | null> {
  return new Promise((resolve) => {
    const req = http.request(
      { host: '127.0.0.1', port, method: 'PUT', path: url, headers },
      (res) => {
        resolve(res.statusCode ?? 0);
        req.destroy();
      },
    );
    req.on('error', () => undefined);
    if (start) req.write(start);
    else req.flushHeaders();
    setTimeout(() => {
      resolve(null);
      req.destroy();
    }, 300);
  });
}

/**
 * The bytes on disk at a browse path.
 *
 * @param url - The browse path.
 * @returns The bytes.
 */
const onDisk = (url: string): Buffer =>
  fs.readFileSync(fsPathOf(url, getRoots(getConfig().roots)));

const BYTES = Buffer.from([0, 1, 2, 255, 10, 13]);

describe('fileUpload over HTTP', () => {
  it('takes an MCP key with curl -T headers (no Content-Type)', async () => {
    const res = await put(
      `/api/upload${root}/up.bin`,
      { ...ADMIN_MCP, 'content-length': String(BYTES.length) },
      BYTES,
    );
    expect(res).toMatchObject({
      status: 200,
      body: { created: `${root}/up.bin`, size: BYTES.length },
    });
    expect(onDisk(`${root}/up.bin`).equals(BYTES)).toBe(true);
  });

  it('takes a session with application/octet-stream', async () => {
    const cookie = `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`;
    const res = await put(
      `/api/upload${root}/session.bin`,
      { cookie, 'content-type': 'application/octet-stream' },
      BYTES,
    );
    expect(res.status).toBe(200);
    expect(onDisk(`${root}/session.bin`).equals(BYTES)).toBe(true);
  });

  it('refuses an unauthenticated upload before its body is sent (401)', async () => {
    const res = await put(`/api/upload${root}/anon.bin`, {
      // Over the size limit too: the access hook answers first.
      'content-length': String(60 * MiB),
    });
    expect([res.status, res.code]).toEqual([401, 'SERVER_UNAUTHORIZED']);
  });

  it('refuses a Content-Length over files.uploadMaxMb before the body is sent (413)', async () => {
    expect(getConfig().files.uploadMaxMb).toBe(50);
    const res = await put(`/api/upload${root}/big.bin`, {
      ...ADMIN_MCP,
      'content-length': String(50 * MiB + 1),
    });
    expect([res.status, res.code]).toEqual([413, 'SERVER_TOO_LARGE']);
    expect(res.body.message).toContain('files.uploadMaxMb');
    expect(fs.existsSync(path.join(mcp.wire.dir, 'big.bin'))).toBe(false);
  });

  it('lets a Content-Length of exactly files.uploadMaxMb through to its body', async () => {
    // Headers only: past the hook the server waits for the body.
    expect(
      await answerBeforeBodyEnds(`/api/upload${root}/edge.bin`, {
        ...ADMIN_MCP,
        'content-length': String(50 * MiB),
      }),
    ).toBeNull();
  });

  it('takes a chunked body, which declares no length', async () => {
    const res = await put(`/api/upload${root}/chunked.bin`, ADMIN_MCP, [
      Buffer.from('ab'),
      Buffer.from('cd'),
    ]);
    expect(res).toMatchObject({ status: 200, body: { size: 4 } });
    expect(onDisk(`${root}/chunked.bin`).toString()).toBe('abcd');
  });

  it('stops a chunked body at files.uploadMaxMb (413), writing nothing', async () => {
    const configPath = getConfig().configPath;
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
      files?: object;
    };
    fs.writeFileSync(
      configPath,
      JSON.stringify({ ...config, files: { ...config.files, uploadMaxMb: 1 } }),
    );
    initConfig(configPath);
    const half = Buffer.alloc(MiB / 2);
    expect(
      (await put(`/api/upload${root}/max.bin`, ADMIN_MCP, [half, half])).status,
    ).toBe(200);
    // Refused as soon as the limit is passed, before the body ends.
    expect(
      await answerBeforeBodyEnds(
        `/api/upload${root}/over.bin`,
        ADMIN_MCP,
        Buffer.alloc(MiB + 1),
      ),
    ).toBe(413);
    expect(fs.existsSync(path.join(mcp.wire.dir, 'over.bin'))).toBe(false);
  });

  it.each([
    ['without a credential', {}, 401],
    ['over files.uploadMaxMb', ADMIN_MCP, 413],
  ])(
    'answers an upload %s that expects 100-continue without its body',
    async (_what, headers, status) => {
      expect(
        await answerBeforeBodyEnds(`/api/upload${root}/expect.bin`, {
          ...headers,
          expect: '100-continue',
          'content-length': String(60 * MiB),
        }),
      ).toBe(status);
    },
  );

  it('refuses another media type (415)', async () => {
    const res = await put(
      `/api/upload${root}/up.json`,
      { ...ADMIN_MCP, 'content-type': 'application/json' },
      Buffer.from('{}'),
    );
    expect(res.status).toBe(415);
    expect(fs.existsSync(path.join(mcp.wire.dir, 'up.json'))).toBe(false);
  });

  it('never overwrites (409)', async () => {
    await put(`/api/upload${root}/once.bin`, ADMIN_MCP, BYTES);
    const res = await put(
      `/api/upload${root}/once.bin`,
      ADMIN_MCP,
      Buffer.from('new'),
    );
    expect([res.status, res.code]).toEqual([409, 'SERVER_CONFLICT']);
    expect(onDisk(`${root}/once.bin`).equals(BYTES)).toBe(true);
  });
});

describe('fileUpload refusals', () => {
  it('refuses a share credential (403 SERVER_INSIDER_REQUIRED)', async () => {
    const k = computePathKey(WIRE_SEEDS.admin, `${root}/shared.bin`);
    const res = await put(`/api/upload${root}/shared.bin?k=${k}`, {}, BYTES);
    expect([res.status, res.code]).toEqual([403, 'SERVER_INSIDER_REQUIRED']);
  });

  it('takes a scoped MCP key only within its scopes (403 outside)', async () => {
    expect(
      (await put(`/api/upload${root}/public/in.bin`, SCOPED_MCP, BYTES)).status,
    ).toBe(200);
    const res = await put(`/api/upload${root}/scoped.bin`, SCOPED_MCP, BYTES);
    expect([res.status, res.code]).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
  });

  it('refuses an mcp.scopes folder and the config file to an MCP key', async () => {
    for (const url of [`${root}/private/x.bin`, mcp.configUrl])
      expect((await put(`/api/upload${url}`, ADMIN_MCP, BYTES)).status).toBe(
        403,
      );
  });
});
