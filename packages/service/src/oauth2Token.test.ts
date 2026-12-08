// @vitest-environment node
/**
 * `POST /oauth2/token` through the real app (spec 3.19 §5.1 points 5-6, §5.2, §6.4, §6.5; Decisions 141, 155): every error of §6.5 as an RFC 6749 body with `Cache-Control: no-store` (`invalid_client` a 400); a code exchanged once, by its client, with its redirect URI and PKCE verifier, for its resource; a second use revoking the grant the first created; a refresh rotating the grant's tokens whatever `scope` it sends, refused to another client.
 */

import fs from 'node:fs';

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { getConfig } from './config/index.js';
import { CODE_TTL_MS } from './services/authorizationServer/codes.js';
import type { ActiveAuthorizationServer } from './services/authorizationServer/runtime.js';
import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  patchConfig,
  TEST_CLIENT_ID,
} from './testing/grantWire.js';
import { type McpWire, startMcpWire } from './testing/mcpWire.js';
import {
  enableOAuth,
  eventsOf,
  MCP_RESOURCE,
  type OAuthClient,
  oauthClient,
  pkcePair,
  REDIRECT_URI,
} from './testing/oauth2Client.js';

let mcp: McpWire;
let as: ActiveAuthorizationServer;
let client: OAuthClient;

beforeAll(async () => {
  mcp = await startMcpWire();
  client = oauthClient(mcp);
});

beforeEach(async () => {
  mcp.wire.reset();
  mcp.apply();
  as = await enableOAuth(mcp);
});

afterEach(() => {
  vi.useRealTimers();
  disableAuthorizationServer(mcp);
});

afterAll(async () => {
  await mcp.wire.close();
});

/** A code exchange's fields, with changes. */
const exchange = (
  code: string,
  verifier: string,
  change: Record<string, string | undefined> = {},
): Record<string, string> => {
  const fields: Record<string, string | undefined> = {
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    client_id: TEST_CLIENT_ID,
    code_verifier: verifier,
    resource: MCP_RESOURCE,
    ...change,
  };
  return Object.fromEntries(
    Object.entries(fields).filter(
      (e): e is [string, string] => e[1] !== undefined,
    ),
  );
};

/** What an error reply says: status, caching and the RFC 6749 body. */
const errorOf = (res: {
  statusCode: number;
  headers: Record<string, unknown>;
  json: () => unknown;
}) => {
  const body = res.json() as Record<string, unknown>;
  return {
    status: res.statusCode,
    cache: res.headers['cache-control'],
    error: body['error'],
    described: typeof body['error_description'] === 'string',
    keys: Object.keys(body).sort(),
  };
};

/** The RFC 6749 error reply of a code. */
const failed = (error: string) => ({
  status: 400,
  cache: 'no-store',
  error,
  described: true,
  keys: ['error', 'error_description'],
});

describe('the token request itself', () => {
  it('must be form-encoded (invalid_request), JSON included', async () => {
    for (const [type, payload] of [
      ['application/json', JSON.stringify({ grant_type: 'refresh_token' })],
      ['application/json', '{not json'],
      ['text/plain', 'grant_type=refresh_token'],
    ]) {
      const res = await mcp.wire.app.inject({
        method: 'POST',
        url: '/oauth2/token',
        headers: { 'content-type': type },
        payload,
      });
      expect(errorOf(res)).toEqual(failed('invalid_request'));
    }
    const empty = await mcp.wire.app.inject({
      method: 'POST',
      url: '/oauth2/token',
    });
    expect(errorOf(empty)).toEqual(failed('invalid_request'));
  });

  it.each([
    ['no grant_type', {}, 'invalid_request'],
    [
      'an unknown grant_type',
      { grant_type: 'password' },
      'unsupported_grant_type',
    ],
    [
      'client_credentials',
      { grant_type: 'client_credentials' },
      'unsupported_grant_type',
    ],
    [
      'a code request without its verifier',
      {
        grant_type: 'authorization_code',
        code: 'c',
        redirect_uri: REDIRECT_URI,
        client_id: TEST_CLIENT_ID,
      },
      'invalid_request',
    ],
    [
      'an unknown client',
      {
        grant_type: 'refresh_token',
        refresh_token: 'r',
        client_id: 'https://evil.example/c.json',
      },
      'invalid_client',
    ],
    [
      'an unknown resource',
      {
        grant_type: 'refresh_token',
        refresh_token: 'r',
        client_id: TEST_CLIENT_ID,
        resource: 'https://wire.test/other',
      },
      'invalid_target',
    ],
    [
      'a refresh token nobody holds',
      {
        grant_type: 'refresh_token',
        refresh_token: 'r',
        client_id: TEST_CLIENT_ID,
      },
      'invalid_grant',
    ],
  ])('answers %s', async (_name, fields, error) => {
    expect(errorOf(await client.token(fields))).toEqual(failed(error));
  });

  it('answers 404 while the authorization server is off', async () => {
    disableAuthorizationServer(mcp);
    const res = await client.token({ grant_type: 'refresh_token' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'SERVER_NOT_FOUND' });
  });
});

describe('the authorization code', () => {
  it('is exchanged for a grant and its tokens (spec §6.4)', async () => {
    const { code, verifier } = await client.codeFor({ permission: 'read' });
    const res = await client.token(exchange(code, verifier));
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toEqual({
      access_token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) as unknown,
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) as unknown,
      scope: 'read offline_access',
    });
    expect(as.store.listFor(WIRE_EMAILS.admin)).toEqual([
      expect.objectContaining({
        clientId: TEST_CLIENT_ID,
        clientName: 'Test client',
        resource: 'mcp',
        permission: 'read',
      }),
    ]);
    expect(await eventsOf(mcp, 'grant_issued')).toHaveLength(1);
  });

  it('names no offline_access when it was not asked for, and may omit resource', async () => {
    const { code, verifier } = await client.codeFor({
      query: { scope: 'write' },
    });
    const res = await client.token(
      exchange(code, verifier, { resource: undefined }),
    );
    expect(res.json()).toMatchObject({ scope: 'write' });
  });

  it.each([
    [
      'another client',
      { client_id: 'https://other.example/c.json' },
      'invalid_client',
    ],
    [
      'another redirect URI',
      { redirect_uri: 'https://client.example/other' },
      'invalid_grant',
    ],
    [
      'a wrong PKCE verifier',
      { code_verifier: pkcePair().verifier },
      'invalid_grant',
    ],
    ['an unknown code', { code: 'nope' }, 'invalid_grant'],
  ])('is refused with %s, and used up', async (_name, change, error) => {
    const { code, verifier } = await client.codeFor();
    expect(
      errorOf(await client.token(exchange(code, verifier, change))),
    ).toEqual(failed(error));
    expect(as.store.list()).toEqual([]);
  });

  it('presented by another allowed client is invalid_grant, and used up', async () => {
    as = await enableOAuth(mcp, {
      clients: {
        static: [
          {
            clientId: TEST_CLIENT_ID,
            name: 'Test client',
            redirectUris: [REDIRECT_URI],
          },
          { clientId: 'other', name: 'Other', redirectUris: [REDIRECT_URI] },
        ],
      },
    });
    const { code, verifier } = await client.codeFor();
    expect(
      errorOf(
        await client.token(exchange(code, verifier, { client_id: 'other' })),
      ),
    ).toEqual(failed('invalid_grant'));
    expect(errorOf(await client.token(exchange(code, verifier)))).toEqual(
      failed('invalid_grant'),
    );
  });

  it('is refused after 60 seconds', async () => {
    const { code, verifier } = await client.codeFor();
    vi.useFakeTimers({ now: Date.now() + CODE_TTL_MS, toFake: ['Date'] });
    expect(errorOf(await client.token(exchange(code, verifier)))).toEqual(
      failed('invalid_grant'),
    );
  });

  it('presented again revokes the grant its first use created', async () => {
    const { code, verifier } = await client.codeFor();
    const first = await client.token(exchange(code, verifier));
    expect(first.statusCode).toBe(200);
    const [grant] = as.store.list();
    expect(errorOf(await client.token(exchange(code, verifier)))).toEqual(
      failed('invalid_grant'),
    );
    expect(as.store.list()).toEqual([]);
    expect(
      as.tokens.lookup(first.json<{ access_token: string }>().access_token),
    ).toBeUndefined();
    expect(await eventsOf(mcp, 'grant_reused')).toEqual([
      expect.objectContaining({ grantId: grant.id, actor: WIRE_EMAILS.admin }),
    ]);
    expect((await eventsOf(mcp, 'grant_revoked'))[0]).toMatchObject({
      grantId: grant.id,
      reason: 'reused',
    });
  });

  it('presented twice at once ends with no grant and no tokens', async () => {
    const { code, verifier } = await client.codeFor();
    const answers = await Promise.all([
      client.token(exchange(code, verifier)),
      client.token(exchange(code, verifier)),
    ]);
    // The second arrives while the first creates its grant: the grant ends
    // at once and the first gets no tokens either.
    for (const res of answers)
      expect(errorOf(res)).toEqual(failed('invalid_grant'));
    expect(as.store.list()).toEqual([]);
    expect(as.tokens.size).toBe(0);
    expect((await eventsOf(mcp, 'grant_revoked'))[0]).toMatchObject({
      reason: 'reused',
    });
  });

  it('is invalid_grant once its insider is gone from config', async () => {
    const { code, verifier } = await client.codeFor({ role: 'scoped' });
    const { insiders } = JSON.parse(
      fs.readFileSync(getConfig().configPath, 'utf8'),
    ) as { insiders: Record<string, unknown> };
    patchConfig({
      insiders: Object.fromEntries(
        Object.entries(insiders).filter(([e]) => e !== WIRE_EMAILS.scoped),
      ),
    });
    expect(errorOf(await client.token(exchange(code, verifier)))).toEqual(
      failed('invalid_grant'),
    );
  });

  it('is invalid_client once the client is no longer allowed', async () => {
    const { code, verifier } = await client.codeFor();
    as = await enableOAuth(mcp, { clients: { static: [] } });
    expect(errorOf(await client.token(exchange(code, verifier)))).toEqual(
      failed('invalid_client'),
    );
  });
});

describe('the refresh token', () => {
  const refresh = (token: string, change: Record<string, string> = {}) =>
    client.token({
      grant_type: 'refresh_token',
      refresh_token: token,
      client_id: TEST_CLIENT_ID,
      resource: MCP_RESOURCE,
      ...change,
    });

  it('rotates, keeping the level whatever scope it sends', async () => {
    const first = await client.connect({ permission: 'read' });
    const res = await refresh(first.refresh_token, { scope: 'destructive' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const next = res.json<typeof first>();
    expect(next.scope).toBe('read');
    expect(next.refresh_token).not.toBe(first.refresh_token);
    expect(next.access_token).not.toBe(first.access_token);
    expect(as.store.list()[0].permission).toBe('read');
  });

  it('may omit resource', async () => {
    const first = await client.connect();
    const res = await client.token({
      grant_type: 'refresh_token',
      refresh_token: first.refresh_token,
      client_id: TEST_CLIENT_ID,
    });
    expect(res.statusCode).toBe(200);
  });

  it('of another client is invalid_grant and rotates nothing', async () => {
    as = await enableOAuth(mcp, {
      clients: {
        static: [
          {
            clientId: TEST_CLIENT_ID,
            name: 'Test client',
            redirectUris: [REDIRECT_URI],
          },
          { clientId: 'other', name: 'Other', redirectUris: [REDIRECT_URI] },
        ],
      },
    });
    const first = await client.connect();
    expect(
      errorOf(await refresh(first.refresh_token, { client_id: 'other' })),
    ).toEqual(failed('invalid_grant'));
    expect((await refresh(first.refresh_token)).statusCode).toBe(200);
  });
});
