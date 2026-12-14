// @vitest-environment node
/**
 * A grant's access token at `/mcp` (spec 3.19 §5.3, §5.4; Decision 146): admitted while live; the tool list the same at every level, a tool beyond the level answering 403 naming the missing permission; refused once the grant is revoked or while the authorization server is off; `server_record` filed with a write grant and refused with a read grant or a browser session.
 */

import { createHash } from 'node:crypto';

import { toToolName } from '@karmaniverous/jeeves/catalog';
import { INITIALIZE, rpcTo, textOf } from '@karmaniverous/jeeves/mcp/testing';
import { recordInput } from '@karmaniverous/jeeves-server-claude/contracts/fixtures';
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

import {
  bearerRequiredError,
  missingPermissionError,
} from './api/identityAccess.js';
import { createSessionCookie } from './auth/session.js';
import { revokeGrant } from './services/authorizationServer/grants.js';
import type { ActiveAuthorizationServer } from './services/authorizationServer/runtime.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  enableAuthorizationServer,
  grantFor,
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

/** A read entry inside the admin's scopes. */
const read = () => ['GET', `/api/file${root}/public/shared.md`] as const;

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

  it('files server_record with a write grant, and answers a read grant 403 naming write (Decisions 45, 179)', async () => {
    const call = async (level: 'read' | 'write') => {
      const client = await connectMcp(mcp.wire.app, await tokenAt(level));
      try {
        return await client.callTool({
          name: toToolName(MCP_TOOL_PREFIX, 'record'),
          arguments: recordInput.valid.minimal,
        });
      } finally {
        await client.close();
      }
    };
    expect(routeErrorOf(await call('read'))).toMatchObject({
      statusCode: 403,
      code: 'SERVER_FORBIDDEN',
      message: missingPermissionError('write', 'read'),
    });
    // A browser session is no bearer: 403 naming write, through the hook.
    const session = await mcp.wire.app.inject({
      method: 'POST',
      url: '/api/record',
      headers: {
        cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`,
      },
      payload: recordInput.valid.minimal,
    });
    expect(session.statusCode).toBe(403);
    expect(jsonBody<{ message: string }>(session).message).toBe(
      bearerRequiredError('write'),
    );
    const filed = await call('write');
    expect(filed.isError).toBeFalsy();
    // No insider route in the wire config: answered, not filed.
    expect(JSON.parse(textOf(filed))).toMatchObject({
      matched: null,
      recordId: recordInput.valid.minimal.recordId,
    });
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
