// @vitest-environment node
/**
 * A grant's access token through the real app (spec 3.19 §5.3, §5.4; Decisions 127, 128, 134, 141, 145, 146): admitted on the `mcp` resource's entries up to its level (403 naming the missing permission above it), never elsewhere (401: no access token is for another entry); held to the insider's scopes and the MCP fence without a share-credential fallback; never an admin; held to what an MCP caller may do (`expectedSha256`), minting no link yet; reported by `authStatus` with its client and level; admitted at `/mcp`, whose tool list is the same for every level; and refused once revoked or while the authorization server is off.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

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

import { INVALID_BEARER_ERROR } from './api/accessHook.js';
import { missingPermissionError } from './api/identityAccess.js';
import { createSessionCookie } from './auth/session.js';
import { GRANT_LINK_ERROR } from './routes/api/linkIssue.js';
import { revokeGrant } from './services/authorizationServer/grants.js';
import type { ActiveAuthorizationServer } from './services/authorizationServer/runtime.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  enableAuthorizationServer,
  grantFor,
  TEST_CLIENT_ID,
} from './testing/grantWire.js';
import { bearer, connectMcp, routeErrorOf } from './testing/mcpClient.js';
import { jsonBody, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;
let as: ActiveAuthorizationServer;
let root: string;

beforeAll(async () => {
  mcp = await startMcpWire();
  root = mcp.wire.rootUrl;
});

beforeEach(async () => {
  mcp.wire.reset();
  mcp.apply();
  as = await enableAuthorizationServer(mcp);
});

afterEach(() => {
  disableAuthorizationServer(mcp);
});

afterAll(async () => {
  await mcp.wire.close();
});

/** Send a request with a bearer token; answer status, code and message. */
async function send(
  token: string,
  method: 'GET' | 'POST' | 'PUT',
  url: string,
  payload?: object,
) {
  const res = await mcp.wire.app.inject({
    method,
    url,
    headers: bearer(token),
    ...(payload ? { payload } : {}),
  });
  const body = jsonBody<{ code: string; message: string }>(res);
  return { status: res.statusCode, code: body.code, message: body.message };
}

/** A token of a fresh grant of the admin insider at a level. */
const tokenAt = async (level: 'read' | 'write' | 'destructive') =>
  (await grantFor(as, level)).tokens.accessToken;

const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const SHARED = '# Shared\n';

/** One entry per level, each inside the admin's scopes. */
const read = () => ['GET', `/api/file${root}/public/shared.md`] as const;
const write = () =>
  [
    'PUT',
    `/api/file${root}/public/shared.md`,
    { content: SHARED, expectedSha256: sha(SHARED) },
  ] as const;
const destructive = () =>
  [
    'POST',
    `/api/delete${root}/public/shared.md`,
    { userConfirmed: true },
  ] as const;

describe('permission levels (Decisions 128, 141)', () => {
  it.each([
    ['read', [200, 403, 403]],
    ['write', [200, 200, 403]],
    ['destructive', [200, 200, 200]],
  ] as const)(
    'a %s grant reaches %j of read, write and destructive entries',
    async (level, statuses) => {
      const token = await tokenAt(level);
      const got = [];
      for (const [method, url, payload] of [read(), write(), destructive()])
        got.push((await send(token, method, url, payload)).status);
      expect(got).toEqual(statuses);
    },
  );

  it('names the missing permission in the 403', async () => {
    const token = await tokenAt('write');
    const [method, url, payload] = destructive();
    expect(await send(token, method, url, payload)).toEqual({
      status: 403,
      code: 'SERVER_FORBIDDEN',
      message: missingPermissionError('destructive', 'write'),
    });
  });
});

describe('resource (Decision 127)', () => {
  it.each([
    ['an insider entry of no resource (share)', 'POST', '/api/share'],
    ['a session-only entry (grants)', 'GET', '/api/grants'],
    ['an admin entry (config)', 'GET', '/config'],
  ] as const)('refuses a token on %s with 401', async (_name, method, url) => {
    const token = await tokenAt('destructive');
    expect(
      await send(
        token,
        method,
        url,
        method === 'POST' ? { path: `${root}/doc.md` } : undefined,
      ),
    ).toMatchObject({
      status: 401,
      code: 'SERVER_UNAUTHORIZED',
      message: INVALID_BEARER_ERROR,
    });
  });
});

describe('scopes and the fence', () => {
  it('holds the insider to its scopes, with no share-credential fallback', async () => {
    const token = (await grantFor(as, 'read', WIRE_EMAILS.scoped)).tokens
      .accessToken;
    expect(await send(token, 'GET', `/api/file${root}/doc.md`)).toMatchObject({
      status: 403,
      code: 'SERVER_OUT_OF_SCOPE',
    });
  });

  it('keeps every caller out of grantDir (Decision 145), a grant and a session alike', async () => {
    const grantDir = path.join(mcp.wire.dir, 'grants');
    expect(fs.existsSync(grantDir)).toBe(false);
    const token = await tokenAt('destructive');
    const [file] = fs.readdirSync(grantDir);
    // The MCP wire serves its temp dir, which holds grantDir, as `wirebase`.
    const browse = `/api/file/wirebase/grants/${file}`;
    expect((await send(token, 'GET', browse)).status).toBe(403);
    const session = {
      cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`,
    };
    const res = await mcp.wire.app.inject({
      method: 'POST',
      url: `/api/delete/wirebase/grants/${file}`,
      headers: session,
      payload: { userConfirmed: true },
    });
    expect(res.statusCode).toBe(403);
    expect(fs.readdirSync(grantDir)).toEqual([file]);
  });
});

describe('what an MCP caller may do', () => {
  it('is never an admin, and authStatus names the grant', async () => {
    const token = await tokenAt('write');
    const res = await mcp.wire.app.inject({
      method: 'GET',
      url: '/api/auth/status',
      headers: bearer(token),
    });
    expect(res.json()).toMatchObject({
      authenticated: true,
      email: WIRE_EMAILS.admin,
      isInsider: true,
      isAdmin: false,
      via: 'grant',
      client: { id: TEST_CLIENT_ID, name: 'Test client' },
      permission: 'write',
    });
  });

  it('must send expectedSha256 to write', async () => {
    const token = await tokenAt('write');
    expect(
      await send(token, 'PUT', `/api/file${root}/public/shared.md`, {
        content: SHARED,
      }),
    ).toMatchObject({ status: 400, code: 'SERVER_INVALID_REQUEST' });
  });

  it.each([
    [
      'a download link',
      'GET',
      `/api/download-link{root}/public/shared.md`,
      undefined,
    ],
    [
      'an upload link',
      'POST',
      `/api/upload-link{root}/public/new.md`,
      { mode: 'create' },
    ],
  ] as const)(
    'mints no %s yet (its links must end with it)',
    async (link, method, url, payload) => {
      const token = await tokenAt('destructive');
      expect(
        await send(token, method, url.replace('{root}', root), payload),
      ).toEqual({
        status: 403,
        code: 'SERVER_FORBIDDEN',
        message: `${GRANT_LINK_ERROR} ${link}`,
      });
    },
  );
});

describe('/mcp', () => {
  it('admits a live access token', async () => {
    const token = await tokenAt('read');
    const res = await rpcTo(mcp.wire.app, 'initialize', INITIALIZE, {
      headers: bearer(token),
    });
    expect(res.statusCode).toBe(200);
  });

  it('lists every tool at every level, and a tool beyond the level answers 403 naming it (Decision 146)', async () => {
    const token = await tokenAt('read');
    const client = await connectMcp(mcp.wire.app, token);
    try {
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name)).toContain(
        toToolName(MCP_TOOL_PREFIX, 'pathDelete'),
      );
      const result = await client.callTool({
        name: toToolName(MCP_TOOL_PREFIX, 'fileWrite'),
        arguments: {
          path: `${root}/public/shared.md`,
          content: SHARED,
          expectedSha256: sha(SHARED),
        },
      });
      expect(routeErrorOf(result)).toMatchObject({
        statusCode: 403,
        code: 'SERVER_FORBIDDEN',
        message: missingPermissionError('write', 'read'),
      });
    } finally {
      await client.close();
    }
  });

  it('refuses the token once the grant is revoked', async () => {
    const { grant, tokens } = await grantFor(as, 'read');
    await revokeGrant(as, grant.id, 'insider', WIRE_EMAILS.admin);
    const res = await rpcTo(mcp.wire.app, 'initialize', INITIALIZE, {
      headers: bearer(tokens.accessToken),
    });
    expect(res.statusCode).toBe(401);
    const [method, url] = read();
    expect((await send(tokens.accessToken, method, url)).status).toBe(401);
  });

  it('refuses every token while the authorization server is off', async () => {
    const token = await tokenAt('read');
    disableAuthorizationServer(mcp);
    const res = await rpcTo(mcp.wire.app, 'initialize', INITIALIZE, {
      headers: bearer(token),
    });
    expect(res.statusCode).toBe(401);
    as = await enableAuthorizationServer(mcp);
  });
});
