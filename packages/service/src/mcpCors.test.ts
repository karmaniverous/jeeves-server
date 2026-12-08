// @vitest-environment node
/**
 * `/mcp` from a browser (spec 3.19 §6.8, Decisions 149, 157): it accepts any `Origin` unless `mcp.allowedOrigins` lists hostnames, and answers CORS requests with `Access-Control-Allow-Origin: *`, no credentials, the methods and headers of §6.8 and a 204 preflight cached 600 s; no other route sends a CORS header or answers a preflight.
 */

import { INITIALIZE, rpcTo } from '@karmaniverous/jeeves/mcp/testing';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { patchConfig } from './testing/grantWire.js';
import { bearer, buildServerApp } from './testing/mcpClient.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;

beforeAll(async () => {
  mcp = await startMcpWire();
});

afterAll(async () => {
  await mcp.wire.close();
});

const ORIGIN = 'https://inspector.example';
const ADMIN = bearer(MCP_KEYS.admin);

/** A preflight to a path. */
const preflight = (app: FastifyInstance, url: string) =>
  app.inject({
    method: 'OPTIONS',
    url,
    headers: {
      origin: ORIGIN,
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'authorization, content-type',
    },
  });

/** The `Access-Control-*` headers of a reply. */
const corsHeaders = (headers: Record<string, unknown>): string[] =>
  Object.keys(headers).filter((h) => h.startsWith('access-control-'));

describe('/mcp CORS', () => {
  it('answers a preflight with 204 and the headers of §6.8', async () => {
    const res = await preflight(mcp.wire.app, '/mcp');
    expect(res.statusCode).toBe(204);
    expect(res.headers).toMatchObject({
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
      'access-control-allow-headers':
        'Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
      'access-control-expose-headers':
        'WWW-Authenticate, Mcp-Session-Id, Mcp-Protocol-Version',
      'access-control-max-age': '600',
    });
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('answers a preflight with a query', async () => {
    const res = await preflight(mcp.wire.app, '/mcp?x=1');
    expect(res.statusCode).toBe(204);
  });

  it('sends the allow-origin header, never credentials, on a call and on a 401', async () => {
    const ok = await rpcTo(mcp.wire.app, 'initialize', INITIALIZE, {
      headers: { ...ADMIN, origin: ORIGIN },
    });
    expect(ok.statusCode).toBe(200);
    const refused = await rpcTo(mcp.wire.app, 'initialize', INITIALIZE, {
      headers: { origin: ORIGIN },
    });
    expect(refused.statusCode).toBe(401);
    for (const res of [ok, refused]) {
      expect(res.headers['access-control-allow-origin']).toBe('*');
      expect(res.headers['access-control-expose-headers']).toBe(
        'WWW-Authenticate, Mcp-Session-Id, Mcp-Protocol-Version',
      );
      expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    }
  });

  it.each([
    ['an /api route', '/api/auth/status'],
    ['a content route', '/api/raw/x/doc.md'],
    ['an MCP tool route', '/api/drives'],
    ['the authorize page', '/oauth2/authorize'],
    ['the token route while the authorization server is off', '/oauth2/token'],
    ['a path under /mcp', '/mcp/x'],
    ['a path that only starts like /mcp', '/mcpx'],
    ['the browse page', '/browse/x'],
  ])('sends no CORS header and no preflight answer for %s', async (_n, url) => {
    const res = await preflight(mcp.wire.app, url);
    expect(res.statusCode).toBe(404);
    expect(corsHeaders(res.headers)).toEqual([]);
  });

  it('sends no CORS header on another route called from a browser', async () => {
    const res = await mcp.wire.app.inject({
      method: 'GET',
      url: '/api/auth/status',
      headers: { origin: ORIGIN },
    });
    expect(res.statusCode).toBe(200);
    expect(corsHeaders(res.headers)).toEqual([]);
    expect(res.headers.vary).toBeUndefined();
  });
});

describe('mcp.allowedOrigins', () => {
  let narrowed: FastifyInstance;

  beforeAll(async () => {
    mcp.wire.reset();
    mcp.apply();
    patchConfig({ mcp: { allowedOrigins: ['claude.ai'] } });
    narrowed = await buildServerApp();
    // The running config goes back to the MCP one; the app keeps its own.
    mcp.apply();
  });

  afterAll(async () => {
    await narrowed.close();
  });

  it.each([
    ['a listed origin', 'https://claude.ai', 200],
    ['an origin not listed', ORIGIN, 403],
  ])('narrowed to a list, answers %s with %i', async (_n, origin, status) => {
    const res = await rpcTo(narrowed, 'initialize', INITIALIZE, {
      headers: { ...ADMIN, origin },
    });
    expect(res.statusCode).toBe(status);
  });

  it('admits a request without Origin (a client that is no browser)', async () => {
    const res = await rpcTo(narrowed, 'initialize', INITIALIZE, {
      headers: ADMIN,
    });
    expect(res.statusCode).toBe(200);
  });
});
