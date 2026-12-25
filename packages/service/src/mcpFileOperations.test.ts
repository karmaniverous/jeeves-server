/**
 * File and folder operations through the real access hook (Decisions 39, 48, 214): an insider's MCP key may create, copy and delete where the insider's scopes allow, checked for the source (the access hook) and the destination (the handler). Nobody may copy the config file or delete the folder holding it, since the server's own files are refused for every caller; a share credential is refused outright.
 */

import { computePathKey } from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from './test/wire/wireFixture.js';
import {
  jsonBody,
  MCP_KEYS,
  type McpWire,
  startMcpWire,
} from './testing/mcpWire.js';

let mcp: McpWire;
let root: string;

beforeAll(async () => {
  mcp = await startMcpWire();
  root = mcp.wire.rootUrl;
});

beforeEach(() => {
  mcp.wire.reset();
  mcp.apply();
});

afterAll(async () => {
  await mcp.wire.close();
});

const DENIED_MCP = { authorization: `Bearer ${MCP_KEYS.denied}` };
const ADMIN_MCP = { authorization: `Bearer ${MCP_KEYS.admin}` };
const adminSession = () => ({
  cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`,
});

/**
 * POST to an operation route.
 *
 * @param url - The URL.
 * @param headers - The headers.
 * @param payload - The body.
 * @returns Status and code.
 */
async function post(
  url: string,
  headers: Record<string, string>,
  payload: object = {},
) {
  const res = await mcp.wire.app.inject({
    method: 'POST',
    url,
    headers,
    payload,
  });
  return [res.statusCode, jsonBody<{ code: string }>(res).code];
}

describe("an unscoped insider's MCP key", () => {
  it('creates, copies and deletes inside its scopes', async () => {
    expect(
      await post(`/api/create-file${root}/mcp.md`, ADMIN_MCP, { content: 'm' }),
    ).toEqual([200, undefined]);
    expect(
      await post(`/api/copy${root}/mcp.md`, ADMIN_MCP, {
        destination: root,
        name: 'mcp2.md',
      }),
    ).toEqual([200, undefined]);
    expect(
      await post(`/api/delete${root}/mcp2.md`, ADMIN_MCP, {
        userConfirmed: true,
      }),
    ).toEqual([200, undefined]);
  });

  it("may not copy the server's config file, as nobody may", async () => {
    expect(
      await post(`/api/copy${mcp.configUrl}`, ADMIN_MCP, {
        destination: root,
      }),
    ).toEqual([403, 'SERVER_FORBIDDEN']);
  });

  it('copies into any folder, private ones included', async () => {
    expect(
      await post(`/api/copy${root}/doc.md`, ADMIN_MCP, {
        destination: `${root}/private`,
      }),
    ).toEqual([200, undefined]);
  });
});

describe('the MCP key of an insider denied a folder', () => {
  it('may not copy out of it (the access hook checks the source)', async () => {
    expect(
      await post(`/api/copy${root}/private/secret.md`, DENIED_MCP, {
        destination: root,
      }),
    ).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
  });

  it('may not copy into it (the handler checks the destination)', async () => {
    expect(
      await post(`/api/copy${root}/doc.md`, DENIED_MCP, {
        destination: `${root}/private`,
      }),
    ).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
  });

  it('may not create a file in it', async () => {
    expect(
      await post(`/api/create-file${root}/private/x.md`, DENIED_MCP),
    ).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
  });
});

describe('every caller', () => {
  it("may not delete the folder holding the server's config (403)", async () => {
    expect(
      await post(`/api/delete${mcp.configDirUrl}`, adminSession(), {
        userConfirmed: true,
      }),
    ).toEqual([403, 'SERVER_FORBIDDEN']);
  });

  it('may not use a share credential (403 SERVER_INSIDER_REQUIRED)', async () => {
    const k = computePathKey(WIRE_SEEDS.admin, `${root}/doc.md`);
    expect(
      await post(
        `/api/delete${root}/doc.md?k=${k}`,
        {},
        { userConfirmed: true },
      ),
    ).toEqual([403, 'SERVER_INSIDER_REQUIRED']);
  });
});
