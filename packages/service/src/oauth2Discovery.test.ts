// @vitest-environment node
/**
 * The discovery documents and CORS on the OAuth endpoints through the real app (spec 3.19 §6.1, §6.2, §6.8; Decision 157): both documents without auth, cached 300 s, built from the running config; the documents, token and revoke endpoints answer CORS requests (any origin, never credentials) only while the authorization server runs; the authorize and consent pages never do. Everything answers 404 while it is off.
 */

import type { FastifyInstance } from 'fastify';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';

import { disableAuthorizationServer } from './testing/grantWire.js';
import { type McpWire, startMcpWire } from './testing/mcpWire.js';
import { enableOAuth, ISSUER } from './testing/oauth2Client.js';

let mcp: McpWire;

beforeAll(async () => {
  mcp = await startMcpWire();
});

beforeEach(async () => {
  mcp.wire.reset();
  mcp.apply();
  await enableOAuth(mcp);
});

afterEach(() => {
  disableAuthorizationServer(mcp);
});

afterAll(async () => {
  await mcp.wire.close();
});

const ORIGIN = 'https://inspector.example';

/** A preflight to a path. */
const preflight = (app: FastifyInstance, url: string, method = 'POST') =>
  app.inject({
    method: 'OPTIONS',
    url,
    headers: {
      origin: ORIGIN,
      'access-control-request-method': method,
      'access-control-request-headers': 'content-type',
    },
  });

/** The `Access-Control-*` headers of a reply. */
const corsHeaders = (headers: Record<string, unknown>): string[] =>
  Object.keys(headers).filter((h) => h.startsWith('access-control-'));

const AS_DOC = '/.well-known/oauth-authorization-server';
const MCP_DOC = '/.well-known/oauth-protected-resource/mcp';

describe('the discovery documents', () => {
  it('serve the authorization-server metadata, cached 300 s', async () => {
    const res = await mcp.wire.app.inject({ url: AS_DOC });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=300');
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.json()).toMatchObject({
      issuer: ISSUER,
      authorization_endpoint: `${ISSUER}/oauth2/authorize`,
      token_endpoint: `${ISSUER}/oauth2/token`,
      revocation_endpoint: `${ISSUER}/oauth2/revoke`,
      scopes_supported: ['read', 'write', 'destructive', 'offline_access'],
    });
    expect(res.json()).not.toHaveProperty('registration_endpoint');
  });

  it('serve /mcp’s protected-resource metadata', async () => {
    const res = await mcp.wire.app.inject({ url: MCP_DOC });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=300');
    expect(res.json()).toEqual({
      resource: `${ISSUER}/mcp`,
      authorization_servers: [ISSUER],
      scopes_supported: ['read', 'write', 'destructive'],
      bearer_methods_supported: ['header'],
      resource_name: 'Wire',
    });
  });

  it('answer 404 while the authorization server is off', async () => {
    disableAuthorizationServer(mcp);
    for (const url of [AS_DOC, MCP_DOC]) {
      const res = await mcp.wire.app.inject({ url });
      expect(res.statusCode).toBe(404);
    }
  });
});

describe('CORS on the OAuth endpoints', () => {
  it.each([
    [AS_DOC, 'GET', 'GET, OPTIONS', ''],
    [MCP_DOC, 'GET', 'GET, OPTIONS', ''],
    ['/oauth2/token', 'POST', 'POST, OPTIONS', 'Content-Type'],
    ['/oauth2/revoke', 'POST', 'POST, OPTIONS', 'Content-Type'],
    // '' allows no header beyond the simple ones; an absent list would make
    // @fastify/cors reflect whatever the preflight asks for.
  ])('answers a preflight to %s', async (url, method, methods, allowed) => {
    const res = await preflight(mcp.wire.app, url, method);
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['access-control-allow-methods']).toBe(methods);
    expect(res.headers['access-control-allow-headers']).toBe(allowed);
    expect(res.headers['access-control-max-age']).toBe('600');
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('sends allow-origin, never credentials, on a document and an error', async () => {
    const doc = await mcp.wire.app.inject({
      url: AS_DOC,
      headers: { origin: ORIGIN },
    });
    const error = await mcp.wire.app.inject({
      method: 'POST',
      url: '/oauth2/token',
      headers: {
        origin: ORIGIN,
        'content-type': 'application/x-www-form-urlencoded',
      },
      payload: '',
    });
    expect(error.statusCode).toBe(400);
    for (const res of [doc, error]) {
      expect(res.headers['access-control-allow-origin']).toBe('*');
      expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    }
  });

  it('answers nothing on the authorize and consent pages', async () => {
    for (const url of ['/oauth2/authorize', '/oauth2/authorize/continue']) {
      const res = await preflight(mcp.wire.app, url);
      expect(res.statusCode).toBe(404);
      expect(corsHeaders(res.headers)).toEqual([]);
      const page = await mcp.wire.app.inject({
        url,
        headers: { origin: ORIGIN },
      });
      expect(corsHeaders(page.headers)).toEqual([]);
    }
  });

  it('answers nothing on the OAuth endpoints while the server is off', async () => {
    disableAuthorizationServer(mcp);
    for (const url of [AS_DOC, MCP_DOC, '/oauth2/token', '/oauth2/revoke']) {
      const res = await preflight(mcp.wire.app, url);
      expect(res.statusCode).toBe(404);
      expect(corsHeaders(res.headers)).toEqual([]);
    }
    // /mcp keeps its CORS (always on).
    expect((await preflight(mcp.wire.app, '/mcp')).statusCode).toBe(204);
  });
});
