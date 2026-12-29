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

const DENIED_MCP = { authorization: `Bearer ${MCP_KEYS.denied}` };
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

describe('denied entries are never seen or counted', () => {
  /** The root listing with the entries denied, and an unscoped insider's. */
  const both = async (query: string) => {
    const url = `/api/path${mcp.wire.rootUrl}${query}`;
    return {
      denied: await list(url, DENIED_MCP),
      all: await list(url, session(WIRE_EMAILS.admin)),
    };
  };

  it.each(['', '?sort=name', '?limit=500'])(
    'the denied folder is hidden (query %j)',
    {
      meta: {
        harm: 'access',
        catches: 'A listing shows the names of denied files.',
      },
    },
    async (query) => {
      const { denied, all } = await both(query);
      expect(names(all)).toContain('private');
      expect(names(denied)).not.toContain('private');
    },
  );

  it.each(['?sort=name', '?limit=500'])(
    'the denied folder is not counted in total (query %j)',
    {
      meta: {
        harm: 'access',
        catches: "A listing's total tells how many denied files there are.",
      },
    },
    async (query) => {
      const { denied, all } = await both(query);
      expect(all.total).toBe(all.entries.length);
      expect(denied.total).toBe(all.entries.length - 1);
    },
  );
});
