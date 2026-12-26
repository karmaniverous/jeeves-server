/**
 * Downloads with an MCP key through the real app (Decision 231): raw files and exports, within the insider's scopes, with the key as a bearer token or in `X-Jeeves-Event-Key`, the header a cloud environment adds to every request. That header counts on the downloads alone, and only when the request has no other credential.
 */

import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import {
  jsonBody,
  MCP_KEYS,
  type McpWire,
  startMcpWire,
} from './testing/mcpWire.js';

let mcp: McpWire;

const bearer = (key: string) => ({ authorization: `Bearer ${key}` });
const event = (key: string) => ({ 'x-jeeves-event-key': key });

beforeAll(async () => {
  mcp = await startMcpWire();
  fs.writeFileSync(path.join(mcp.wire.contentDir, 'outside.md'), '# Out\n');
});

afterAll(async () => {
  await mcp.wire.close();
});

/** GET a URL (`{root}`: content root); the reply. */
const get = (url: string, headers: Record<string, string>) =>
  mcp.wire.app.inject({
    method: 'GET',
    url: url.replaceAll('{root}', mcp.wire.rootUrl),
    headers,
  });

/** The status and error code of a reply. */
const outcome = async (url: string, headers: Record<string, string>) => {
  const res = await get(url, headers);
  return [res.statusCode, jsonBody<{ code: string }>(res).code];
};

const RAW = '/api/raw{root}/public/shared.md';

describe.each([
  ['a bearer token', bearer],
  ['X-Jeeves-Event-Key', event],
])('downloads with an MCP key as %s', (_name, header) => {
  it('gives the file, and an archive of what the scopes allow', async () => {
    const raw = await get(RAW, header(MCP_KEYS.scoped));
    expect(raw.statusCode).toBe(200);
    expect(raw.rawPayload).toEqual(
      fs.readFileSync(path.join(mcp.wire.contentDir, 'public', 'shared.md')),
    );
    const zip = await get(
      '/api/export{root}/public?format=zip',
      header(MCP_KEYS.scoped),
    );
    expect(zip.statusCode).toBe(200);
    expect(zip.rawPayload.subarray(0, 2).toString()).toBe('PK');
    expect(zip.body).toContain('shared.md');
  });

  it.each([
    '/api/raw{root}/outside.md',
    '/api/export{root}/outside.md?format=pdf',
    '/api/export{root}/outside.md?format=docx',
    '/api/export{root}?format=zip',
    '/api/mermaid-export{root}/outside.mmd',
    '/api/plantuml-export{root}/outside.puml',
  ])('refuses %s outside the scopes', async (url) => {
    expect(await outcome(url, header(MCP_KEYS.scoped))).toEqual([
      403,
      'SERVER_OUT_OF_SCOPE',
    ]);
  });

  it('refuses a key nobody has', async () => {
    expect(await outcome(RAW, header('0'.repeat(64)))).toEqual([
      401,
      'SERVER_UNAUTHORIZED',
    ]);
  });
});

describe('X-Jeeves-Event-Key on the downloads', () => {
  it.each([
    '/api/file{root}/public/shared.md',
    '/api/path{root}/public',
    '/api/export-cache{root}/public/shared.md',
    '/config',
  ])('is no credential on %s', async (url) => {
    const res = await mcp.wire.app.inject({
      method: url.startsWith('/api/export-cache') ? 'DELETE' : 'GET',
      url: url.replaceAll('{root}', mcp.wire.rootUrl),
      headers: event(MCP_KEYS.admin),
    });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.statusCode).not.toBe(403);
  });

  it('gives way to a bearer token, a session and a key in the URL', async () => {
    const outside = '/api/raw{root}/outside.md';
    // The header's insider may read the file; the other credential may not.
    expect(await outcome(outside, event(MCP_KEYS.admin))).toEqual([
      200,
      undefined,
    ]);
    const cookie = `jeeves_session=${createSessionCookie(WIRE_EMAILS.scoped, WIRE_SESSION_SECRET)}`;
    for (const other of [bearer(MCP_KEYS.scoped), { cookie }])
      expect(
        await outcome(outside, { ...event(MCP_KEYS.admin), ...other }),
      ).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
    expect(
      await outcome(`${outside}?k=${'0'.repeat(64)}`, event(MCP_KEYS.admin)),
    ).toEqual([401, 'SERVER_UNAUTHORIZED']);
  });

  it('tells a cache in front not to keep the reply, which a bearer reply needs no word for', async () => {
    const file = `/api/raw${mcp.wire.rootUrl}/public/shared.md`;
    const cacheControl = async (headers: Record<string, string>) =>
      (await get(file, headers)).headers['cache-control'];
    for (const key of [MCP_KEYS.scoped, 'rotated'])
      expect(await cacheControl(event(key))).toBe('private, no-store');
    expect(await cacheControl(bearer(MCP_KEYS.scoped))).toBeUndefined();
  });

  it('leaves a signed link working, whatever the header holds', async () => {
    const res = await mcp.wire.app.inject({
      method: 'GET',
      url: `/api/download-link${mcp.wire.rootUrl}/outside.md`,
      headers: bearer(MCP_KEYS.admin),
    });
    expect(res.statusCode).toBe(200);
    const link = new URL(res.json<{ url: string }>().url);
    for (const key of [MCP_KEYS.scoped, 'rotated'])
      expect(
        (await get(`${link.pathname}${link.search}`, event(key))).statusCode,
      ).toBe(200);
  });
});
