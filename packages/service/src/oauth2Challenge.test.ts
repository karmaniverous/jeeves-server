// @vitest-environment node
/**
 * The bearer challenge through the real app (spec 3.19 §6.3; Decisions 153, 157): while the authorization server runs, every 401 from `/mcp` carries `WWW-Authenticate: Bearer resource_metadata=…` (with `error="invalid_token"` when a token was sent), and so does a 401 from an `mcp`-resource entry reached over HTTP with a bearer token; a 401 elsewhere, or with the server off, carries none, as before. The body stays the standard error body.
 */

import { INITIALIZE, rpcTo } from '@karmaniverous/jeeves/mcp/testing';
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
import { enableOAuth, ISSUER, sessionOf } from './testing/oauth2Client.js';

let mcp: McpWire;
let enabled = true;

beforeAll(async () => {
  mcp = await startMcpWire();
});

beforeEach(async () => {
  mcp.wire.reset();
  mcp.apply();
  if (enabled) await enableOAuth(mcp);
});

afterEach(() => {
  disableAuthorizationServer(mcp);
});

afterAll(async () => {
  await mcp.wire.close();
});

const CHALLENGE = `Bearer resource_metadata="${ISSUER}/.well-known/oauth-protected-resource/mcp"`;
const INVALID = `${CHALLENGE}, error="invalid_token"`;

/** `initialize` at `/mcp` with headers. */
const atMcp = (headers: Record<string, string>) =>
  rpcTo(mcp.wire.app, 'initialize', INITIALIZE, { headers });

describe('with the authorization server running', () => {
  it.each([
    ['no credential', {}, CHALLENGE],
    ['an unknown bearer token', { authorization: 'Bearer nope' }, INVALID],
    ['an empty bearer', { authorization: 'Bearer' }, INVALID],
    ['the session cookie', sessionOf('admin'), CHALLENGE],
    [
      'the session cookie and a bearer',
      { ...sessionOf('admin'), authorization: 'Bearer nope' },
      INVALID,
    ],
    ['X-API-Key', { 'x-api-key': 'k' }, CHALLENGE],
  ])(
    'a 401 from /mcp for %s carries the challenge',
    async (_name, headers, challenge) => {
      const res = await atMcp(headers);
      expect(res.statusCode).toBe(401);
      expect(res.headers['www-authenticate']).toBe(challenge);
      expect(res.json()).toMatchObject({ code: 'SERVER_UNAUTHORIZED' });
    },
  );

  it('a 401 from an mcp-resource entry over HTTP with a bearer carries it', async () => {
    const res = await mcp.wire.app.inject({
      url: `/api/raw${mcp.wire.rootUrl}/public/shared.md`,
      headers: { authorization: 'Bearer nope' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.headers['www-authenticate']).toBe(INVALID);
    expect(res.json()).toMatchObject({ code: 'SERVER_UNAUTHORIZED' });
  });

  it('a 401 without a bearer, or on an entry of no resource, carries none', async () => {
    const plain = await mcp.wire.app.inject({
      url: `/api/raw${mcp.wire.rootUrl}/public/shared.md`,
    });
    expect(plain.statusCode).toBe(401);
    expect(plain.headers['www-authenticate']).toBeUndefined();
    const sessionOnly = await mcp.wire.app.inject({
      url: '/api/grants',
      headers: { authorization: 'Bearer nope' },
    });
    expect(sessionOnly.statusCode).toBe(401);
    expect(sessionOnly.headers['www-authenticate']).toBeUndefined();
  });
});

describe('with the authorization server off', () => {
  beforeAll(() => {
    enabled = false;
  });

  it('no 401 carries a challenge', async () => {
    for (const res of [
      await atMcp({}),
      await atMcp({ authorization: 'Bearer nope' }),
      await mcp.wire.app.inject({
        url: `/api/raw${mcp.wire.rootUrl}/public/shared.md`,
        headers: { authorization: 'Bearer nope' },
      }),
    ]) {
      expect(res.statusCode).toBe(401);
      expect(res.headers['www-authenticate']).toBeUndefined();
    }
  });
});
