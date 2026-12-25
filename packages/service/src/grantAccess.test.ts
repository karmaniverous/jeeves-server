// @vitest-environment node
/**
 * A grant's access token through the real app (spec 3.19 §5.3, §5.4; Decisions 127, 128, 134, 141, 145, 146): admitted on the `mcp` resource's entries up to its level (403 naming the missing permission above it), never elsewhere (401: no access token is for another entry); held to the insider's scopes, whatever file they cover, without a share-credential fallback; never an admin; held to what an MCP caller may do (`expectedSha256`); its links are in `grantLinks.test.ts`; reported by `authStatus` with its client and level. `/mcp` is in `grantMcp.test.ts`.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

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
import { getConfig } from './config/index.js';
import { authStatusHandlers } from './routes/api/auth-status.js';
import { revokeGrant } from './services/authorizationServer/grants.js';
import type { ActiveAuthorizationServer } from './services/authorizationServer/runtime.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  enableAuthorizationServer,
  grantFor,
  TEST_CLIENT_ID,
} from './testing/grantWire.js';
import { bearer } from './testing/mcpClient.js';
import { jsonBody, type McpWire, startMcpWire } from './testing/mcpWire.js';
import { getRoots, rootUrlOf } from './util/platform.js';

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

describe('scopes', () => {
  it('holds the insider to its scopes, with no share-credential fallback', async () => {
    const token = (await grantFor(as, 'read', WIRE_EMAILS.scoped)).tokens
      .accessToken;
    expect(await send(token, 'GET', `/api/file${root}/doc.md`)).toMatchObject({
      status: 403,
      code: 'SERVER_OUT_OF_SCOPE',
    });
  });

  it('reaches grantDir as its insider does, and nobody deletes a grant (Decisions 145, 214)', async () => {
    const grantDir = path.join(mcp.wire.dir, 'grants');
    expect(fs.existsSync(grantDir)).toBe(false);
    const token = await tokenAt('destructive');
    const [file] = fs.readdirSync(grantDir);
    // The grant file's browse path: under the `wirebase` root on Linux, under
    // its drive letter on Windows (where configured roots don't apply).
    const fileUrl = rootUrlOf(
      path.join(grantDir, file),
      getRoots(getConfig().roots),
    );
    if (fileUrl === null) throw new Error(`no root holds ${grantDir}`);
    const browse = `/api/file${fileUrl}`;
    expect((await send(token, 'GET', browse)).status).toBe(200);
    expect(
      await send(token, 'POST', `/api/delete${fileUrl}`, {
        userConfirmed: true,
      }),
    ).toMatchObject({ status: 403, code: 'SERVER_FORBIDDEN' });
    const session = {
      cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`,
    };
    const res = await mcp.wire.app.inject({
      method: 'POST',
      url: `/api/delete${fileUrl}`,
      headers: session,
      payload: { userConfirmed: true },
    });
    expect(res.statusCode).toBe(403);
    expect(fs.readdirSync(grantDir)).toEqual([file]);
  });
});

describe("a grant of an unscoped insider on the server's config (Decision 216)", () => {
  /** The config file through a grant: its status read, then written. */
  const configThrough = async (level: 'read' | 'write') => {
    const token = await tokenAt(level);
    const text = fs.readFileSync(getConfig().configPath, 'utf8');
    const file = `/api/file${mcp.configUrl}`;
    const content = `${text}\n`;
    const read = await send(token, 'GET', file);
    const written = await send(token, 'PUT', file, {
      content,
      expectedSha256: sha(text),
    });
    const changed = fs.readFileSync(getConfig().configPath, 'utf8') === content;
    return [read.status, written.status, changed];
  };

  it('reads it at read, and changes it only at write', async () => {
    expect(await configThrough('read')).toEqual([200, 403, false]);
    expect(await configThrough('write')).toEqual([200, 200, true]);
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

  it('reports a grant revoked during the request without its client and level', async () => {
    const { grant } = await grantFor(as, 'read');
    await revokeGrant(as, grant.id, 'insider', WIRE_EMAILS.admin);
    const identity = {
      kind: 'grant' as const,
      name: WIRE_EMAILS.admin,
      email: WIRE_EMAILS.admin,
      seed: 'seed',
      scopes: [],
      resource: 'mcp' as const,
      permission: 'read' as const,
      grantId: grant.id,
    };
    const reply = await authStatusHandlers.authStatus(
      {} as never,
      { access: { identity } } as never,
    );
    expect(reply).toMatchObject({ body: { via: 'grant' } });
    expect(JSON.stringify(reply)).not.toContain('"client"');
  });

  it('must send expectedSha256 to write', async () => {
    const token = await tokenAt('write');
    expect(
      await send(token, 'PUT', `/api/file${root}/public/shared.md`, {
        content: SHARED,
      }),
    ).toMatchObject({ status: 400, code: 'SERVER_INVALID_REQUEST' });
  });
});
