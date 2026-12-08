// @vitest-environment node
/**
 * The end-to-end proof of row S2a, part 1 (spec 3.19 §5.1, §5.3, §6.8): a scripted client finds the authorization server from `/mcp`'s 401 alone (challenge, protected-resource metadata, authorization-server metadata), connects as an insider through sign-in and consent with PKCE at a chosen level, and uses `/mcp` with the access token: the tool list is whole, a tool beyond the level answers 403 naming the permission, and a tool within it runs. A browser-based client's CORS preflights are answered and a foreign `Origin` is accepted on `/mcp`. Part 2 (`oauth2Lifecycle.test.ts`) covers refresh, the grace, the restart case, replay, revocation and the sweep.
 */

import { createHash } from 'node:crypto';

import { toToolName } from '@karmaniverous/jeeves/catalog';
import { INITIALIZE, rpcTo } from '@karmaniverous/jeeves/mcp/testing';
import { MCP_TOOL_PREFIX } from '@karmaniverous/jeeves-server-mcp';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';

import { missingPermissionError } from './api/identityAccess.js';
import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  TEST_CLIENT_ID,
} from './testing/grantWire.js';
import { connectMcp, routeErrorOf } from './testing/mcpClient.js';
import { type McpWire, startMcpWire } from './testing/mcpWire.js';
import {
  enableOAuth,
  form,
  FORM_HEADERS,
  ISSUER,
  locationParams,
  type OAuthClient,
  oauthClient,
  pkcePair,
  REDIRECT_URI,
  sessionOf,
} from './testing/oauth2Client.js';

let mcp: McpWire;
let client: OAuthClient;

beforeAll(async () => {
  mcp = await startMcpWire();
  client = oauthClient(mcp);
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

/** The path and query of an absolute URL on the issuer. */
const local = (url: string): string => {
  expect(url.startsWith(ISSUER)).toBe(true);
  return url.slice(ISSUER.length);
};

const SHARED = '# Shared\n';
const sha = (text: string) => createHash('sha256').update(text).digest('hex');

describe('a scripted client connects from nothing but /mcp', () => {
  it('discovers, signs in, consents with PKCE and uses /mcp at the level chosen', async () => {
    const { app } = mcp.wire;

    // 1. /mcp without a token: 401 and the challenge.
    const first = await rpcTo(app, 'initialize', INITIALIZE, { headers: {} });
    expect(first.statusCode).toBe(401);
    const challenge = String(first.headers['www-authenticate']);
    const metadataUrl = /resource_metadata="([^"]+)"/.exec(challenge)![1];

    // 2. The protected-resource metadata names the authorization server.
    const prm = (await app.inject({ url: local(metadataUrl) })).json<{
      resource: string;
      authorization_servers: string[];
    }>();
    expect(prm.resource).toBe(`${ISSUER}/mcp`);
    const [issuer] = prm.authorization_servers;

    // 3. Its metadata names the endpoints.
    const asm = (
      await app.inject({
        url: local(`${issuer}/.well-known/oauth-authorization-server`),
      })
    ).json<{
      authorization_endpoint: string;
      token_endpoint: string;
      scopes_supported: string[];
      code_challenge_methods_supported: string[];
    }>();
    expect(asm.code_challenge_methods_supported).toEqual(['S256']);
    expect(asm.scopes_supported).toContain('offline_access');

    // 4. Authorize, as the browser: sent to the continue URL.
    const { verifier, challenge: pkce } = pkcePair();
    const query = new URLSearchParams({
      response_type: 'code',
      client_id: TEST_CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      code_challenge: pkce,
      code_challenge_method: 'S256',
      state: 'xyz',
      resource: prm.resource,
      scope: asm.scopes_supported.join(' '),
    });
    const started = await app.inject({
      url: `${local(asm.authorization_endpoint)}?${query.toString()}`,
    });
    expect(started.statusCode).toBe(302);
    const continueUrl = String(started.headers.location);

    // 5. Not signed in: the sign-in page, which returns to continue.
    const signIn = await app.inject({ url: continueUrl });
    expect(signIn.body).toContain(encodeURIComponent(continueUrl));

    // 6. Signed in (as sign-in would leave it): the consent page.
    const consent = await app.inject({
      url: continueUrl,
      headers: sessionOf('scoped'),
    });
    expect(consent.body).toContain(WIRE_EMAILS.scoped);
    const requestId = /name="request" value="([^"]+)"/.exec(consent.body)![1];

    // 7. Allow, at read.
    const allowed = await app.inject({
      method: 'POST',
      url: '/oauth2/authorize/continue',
      headers: { ...FORM_HEADERS, ...sessionOf('scoped'), origin: ISSUER },
      payload: form({
        request: requestId,
        decision: 'allow',
        permission: 'read',
      }),
    });
    const answer = locationParams(allowed);
    expect(answer.get('state')).toBe('xyz');
    expect(answer.get('iss')).toBe(ISSUER);

    // 8. The code for tokens.
    const tokenRes = await app.inject({
      method: 'POST',
      url: local(asm.token_endpoint),
      headers: FORM_HEADERS,
      payload: form({
        grant_type: 'authorization_code',
        code: answer.get('code')!,
        redirect_uri: REDIRECT_URI,
        client_id: TEST_CLIENT_ID,
        code_verifier: verifier,
        resource: prm.resource,
      }),
    });
    expect(tokenRes.statusCode).toBe(200);
    const tokens = tokenRes.json<{ access_token: string; scope: string }>();
    expect(tokens.scope).toBe('read offline_access');

    // 9. /mcp with the access token, at read.
    const mcpClient = await connectMcp(app, tokens.access_token);
    try {
      const { tools } = await mcpClient.listTools();
      expect(tools.map((t) => t.name)).toContain(
        toToolName(MCP_TOOL_PREFIX, 'fileWrite'),
      );
      const auth = await mcpClient.callTool({
        name: toToolName(MCP_TOOL_PREFIX, 'authStatus'),
        arguments: {},
      });
      expect(JSON.stringify(auth.content)).toContain('grant');
      const write = await mcpClient.callTool({
        name: toToolName(MCP_TOOL_PREFIX, 'fileWrite'),
        arguments: {
          path: `${mcp.wire.rootUrl}/public/shared.md`,
          content: SHARED,
          expectedSha256: sha(SHARED),
        },
      });
      expect(routeErrorOf(write)).toMatchObject({
        statusCode: 403,
        message: missingPermissionError('write', 'read'),
      });
    } finally {
      await mcpClient.close();
    }
  });

  it('at write, a write tool runs', async () => {
    const tokens = await client.connect({ permission: 'write' });
    const mcpClient = await connectMcp(mcp.wire.app, tokens.access_token);
    try {
      const write = await mcpClient.callTool({
        name: toToolName(MCP_TOOL_PREFIX, 'fileWrite'),
        arguments: {
          path: `${mcp.wire.rootUrl}/public/shared.md`,
          content: 'changed\n',
          expectedSha256: sha(SHARED),
        },
      });
      expect(write.isError).toBeFalsy();
    } finally {
      await mcpClient.close();
    }
  });
});

describe('a browser-based client', () => {
  const ORIGIN = 'https://inspector.example';

  it('gets its preflights answered on the token endpoint and /mcp', async () => {
    for (const url of ['/oauth2/token', '/mcp']) {
      const res = await mcp.wire.app.inject({
        method: 'OPTIONS',
        url,
        headers: {
          origin: ORIGIN,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type',
        },
      });
      expect(res.statusCode).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe('*');
    }
  });

  it('is accepted on /mcp from a foreign Origin with an access token', async () => {
    const tokens = await client.connect();
    const res = await rpcTo(mcp.wire.app, 'initialize', INITIALIZE, {
      headers: {
        authorization: `Bearer ${tokens.access_token}`,
        origin: ORIGIN,
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('*');
  });
});
