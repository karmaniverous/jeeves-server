/**
 * Hidden entries are never listed or counted (T12, Decisions 40 and 71) through the real app: an unscoped insider's MCP key doesn't see the `mcp.scopes` folder or the config file in a listing, its `total`, or a subfolder's `itemCount`, with or without listing parameters, while the same insider's session still sees and counts them; a scoped session counts only what its scopes show.
 */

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

beforeAll(async () => {
  mcp = await startMcpWire();
});

afterAll(async () => {
  await mcp.wire.close();
});

const ADMIN_MCP = { authorization: `Bearer ${MCP_KEYS.admin}` };
const session = (email: string) => ({
  cookie: `jeeves_session=${createSessionCookie(email, WIRE_SESSION_SECRET)}`,
});

/** A listing reply. */
interface Listing {
  entries: { name: string; itemCount: number | null }[];
  total?: number;
}

/** GET a listing. */
async function list(url: string, headers: Record<string, string>) {
  const res = await mcp.wire.app.inject({ method: 'GET', url, headers });
  expect(res.statusCode).toBe(200);
  return jsonBody<Listing>(res) as Listing;
}

const names = (body: Listing) => body.entries.map((e) => e.name);
const countOf = (body: Listing, name: string) =>
  body.entries.find((e) => e.name === name)?.itemCount;

/** The browse path of a folder's parent, and the folder's own name. */
const split = (url: string) => {
  const at = url.lastIndexOf('/');
  return { parent: url.slice(0, at), name: url.slice(at + 1) };
};

describe('an MCP key never sees or counts fenced entries', () => {
  /** The root listing through the MCP key and the same insider's session. */
  const both = async (query: string) => {
    const url = `/api/path${mcp.wire.rootUrl}${query}`;
    return {
      viaKey: await list(url, ADMIN_MCP),
      viaSession: await list(url, session(WIRE_EMAILS.admin)),
    };
  };

  it.each(['', '?sort=name', '?limit=500'])(
    'the mcp.scopes folder is hidden (query %j)',
    async (query) => {
      const { viaKey, viaSession } = await both(query);
      expect(names(viaSession)).toContain('private');
      expect(names(viaKey)).not.toContain('private');
    },
  );

  it.each(['?sort=name', '?limit=500'])(
    'the mcp.scopes folder is not counted in total (query %j)',
    async (query) => {
      const { viaKey, viaSession } = await both(query);
      expect(viaSession.total).toBe(viaSession.entries.length);
      expect(viaKey.total).toBe(viaSession.entries.length - 1);
    },
  );

  it.each(['', '?limit=500'])(
    "a subfolder's itemCount leaves out the fenced config file (query %j)",
    async (query) => {
      const { parent, name } = split(mcp.configDirUrl);
      const url = `/api/path${parent}${query}`;
      const viaKey = countOf(await list(url, ADMIN_MCP), name);
      const viaSession = countOf(
        await list(url, session(WIRE_EMAILS.admin)),
        name,
      );
      const inside = await list(
        `/api/path${mcp.configDirUrl}?limit=500`,
        ADMIN_MCP,
      );
      expect(names(inside)).not.toContain(split(mcp.configUrl).name);
      expect(viaKey).toBe(inside.total);
      expect(viaSession).toBeGreaterThan(viaKey ?? Infinity);
    },
  );
});

describe('a scoped session counts only what its scopes show', () => {
  it('total counts only the entries in scope', async () => {
    const body = await list(
      `/api/path${mcp.wire.rootUrl}?limit=1`,
      session(WIRE_EMAILS.scoped),
    );
    expect(names(body)).toEqual(['public']);
    expect(body.total).toBe(1);
  });
});
