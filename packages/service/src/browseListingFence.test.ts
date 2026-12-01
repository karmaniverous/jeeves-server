/**
 * Hidden entries are never listed or counted (T12, Decisions 40 and 71) through the real app: an unscoped insider's MCP key doesn't see the `mcp.scopes` folder or the config file in a listing, its `total`, or a subfolder's `itemCount`, with or without listing parameters, while the same insider's session still sees and counts them; a scoped session counts only what its scopes show.
 */

import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { getConfig } from './config/index.js';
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

describe('counting a subfolder costs no real-path lookup per child', () => {
  it('the same lookups however many children the subfolder holds', async () => {
    const { parent } = split(mcp.configDirUrl);
    const dir = path.dirname(getConfig().configPath);
    const lookups = vi.spyOn(fs.realpathSync, 'native');
    const added = Array.from({ length: 20 }, (_, i) =>
      path.join(dir, `extra-${String(i)}.txt`),
    );
    try {
      await list(`/api/path${parent}`, ADMIN_MCP);
      const before = lookups.mock.calls.length;
      for (const file of added) fs.writeFileSync(file, 'x');
      lookups.mockClear();
      await list(`/api/path${parent}`, ADMIN_MCP);
      expect(lookups.mock.calls.length).toBe(before);
    } finally {
      for (const file of added) fs.rmSync(file, { force: true });
      lookups.mockRestore();
    }
  });
});

describe('a link to a fenced path is not counted', () => {
  it("leaves a junction to the diagram cache out of its folder's itemCount", async () => {
    const { parent } = split(mcp.diagramCacheUrl);
    const host = path.join(mcp.wire.dir, 'link-host');
    fs.mkdirSync(host, { recursive: true });
    fs.writeFileSync(path.join(host, 'plain.md'), '# plain');
    fs.symlinkSync(
      path.join(mcp.wire.dir, 'diagram-cache'),
      path.join(host, 'cache-link'),
      'junction',
    );
    try {
      const url = `/api/path${parent}?name=link-host`;
      const viaKey = await list(url, ADMIN_MCP);
      const viaSession = await list(url, session(WIRE_EMAILS.admin));
      expect(countOf(viaSession, 'link-host')).toBe(2);
      expect(countOf(viaKey, 'link-host')).toBe(1);
    } finally {
      fs.unlinkSync(path.join(host, 'cache-link'));
      fs.rmSync(host, { recursive: true, force: true });
    }
  });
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
