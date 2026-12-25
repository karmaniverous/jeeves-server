/**
 * Links to jeeves-tools and `jeeves-admin` through the real app (spec 3.22 Design 5): `downloadLink` mints one for any caller with access to `/jeeves-tools`, whatever its credential, and logs it; the link opens exactly that file, more than once, until it expires or its issuer's credential or access ends; no other kind of link opens the route, nor does this one open another; and a root of that name keeps its files' ordinary links.
 */

import { textOf } from '@karmaniverous/jeeves/mcp/testing';
import {
  computeInsiderKey,
  computePathKey,
} from '@karmaniverous/jeeves-server-core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { revokeGrant } from './services/authorizationServer/grants.js';
import { setAdminPlugin } from './services/claude/adminPlugin.js';
import { WIRE_EMAILS, WIRE_SEEDS } from './test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  enableAuthorizationServer,
  grantFor,
} from './testing/grantWire.js';
import { connectMcp } from './testing/mcpClient.js';
import { MCP_KEYS } from './testing/mcpWire.js';
import {
  bearer,
  MACHINE,
  SESSIONS,
  tools,
  TOOLS_MCP,
  useToolsFixture,
} from './testing/toolsWire.js';
import { type ConfigFile, patchConfig } from './testing/uploadWire.js';
import { call, type CallHeaders } from './testing/wireCalls.js';

useToolsFixture();
afterEach(() => {
  vi.useRealTimers();
});

const get = (url: string, headers: CallHeaders = {}) =>
  call(tools.mcp.wire.app, 'GET', url, headers);

const ask = (headers: CallHeaders, file = 'jeeves-tools.tgz') =>
  get(`/api/download-link/jeeves-tools/${encodeURIComponent(file)}`, headers);

/** A link's path and query, minted for a caller. */
async function linkFor(headers: CallHeaders, file?: string): Promise<string> {
  const reply = await ask(headers, file);
  expect(reply.status).toBe(200);
  const { pathname, search } = new URL(String(reply.body.url));
  return `${pathname}${search}`;
}

const machine = (key: string): CallHeaders => ({ 'x-test-key': key });

/** Change one setting of the admin insider. */
const setAdmin = (key: string, value: unknown) => {
  patchConfig((c: ConfigFile) => {
    c.insiders[WIRE_EMAILS.admin][key] = value;
  });
};

describe('minting', () => {
  it('answers a link to the version served now, for as long as the config says, and logs it', async () => {
    patchConfig((c: ConfigFile) => {
      c.files = { downloadLinkTtlMinutes: 7 };
    });
    const before = Date.now();
    const reply = await ask(SESSIONS.admin());
    expect(Object.keys(reply.body)).toEqual(['url', 'exp']);
    const url = new URL(String(reply.body.url));
    expect(url.origin).toBe('https://wire.test');
    expect(url.pathname).toBe(`/jeeves-tools/${tools.tgz}`);
    expect([...url.searchParams.keys()]).toEqual(['k', 'exp']);
    const exp = Number(reply.body.exp);
    expect(exp).toBeGreaterThanOrEqual(before + 7 * 60_000);
    expect(exp).toBeLessThanOrEqual(Date.now() + 7 * 60_000);
    const events = await tools.mcp.wire.app.inject({
      url: '/api/events?limit=100',
      headers: SESSIONS.admin(),
    });
    expect(
      events
        .json<Record<string, unknown>[]>()
        .filter((e) => e.kind === 'download_link_issued'),
    ).toEqual([
      expect.objectContaining({
        actor: WIRE_EMAILS.admin,
        path: `/jeeves-tools/${tools.tgz}`,
        exp: reply.body.exp,
      }),
    ]);
  });

  it.each<[string, () => CallHeaders]>([
    ['a session', SESSIONS.toolsOnly],
    ['an MCP key', () => bearer(TOOLS_MCP.toolsOnly)],
    ['a machine key', () => machine(MACHINE.ci)],
  ])(
    'gives %s allowed only /jeeves-tools/** a link to each file, usable more than once',
    async (_who, headers) => {
      for (const file of [tools.zip, 'jeeves-admin.zip', tools.tgz]) {
        const link = await linkFor(headers(), file);
        expect((await get(link)).status).toBe(200);
        expect((await get(link)).status).toBe(200);
      }
    },
  );

  it('is refused without access (403) or an identity (401), for a file not offered (404)', async () => {
    expect((await ask(SESSIONS.noTools())).status).toBe(403);
    expect((await ask(SESSIONS.elsewhere())).status).toBe(403);
    expect((await ask(bearer(TOOLS_MCP.noTools))).status).toBe(403);
    expect((await ask(machine(MACHINE.noTools))).status).toBe(403);
    expect((await ask(machine(MACHINE.internal))).status).toBe(403);
    expect((await ask({})).status).toBe(401);
    expect((await ask(SESSIONS.admin(), 'other.tgz')).status).toBe(404);
    setAdminPlugin(undefined);
    expect((await ask(SESSIONS.admin())).status).toBe(404);
  });

  it('is refused without access even beside a share key for the path', async () => {
    const path = '/jeeves-tools/jeeves-tools.tgz';
    const share = computePathKey(WIRE_SEEDS.admin, path);
    const reply = await get(
      `/api/download-link${path}?k=${share}`,
      SESSIONS.noTools(),
    );
    expect([reply.status, reply.code]).toEqual([403, 'SERVER_OUT_OF_SCOPE']);
  });

  it('works over MCP with server_download_link', async () => {
    const client = await connectMcp(tools.mcp.wire.app, MCP_KEYS.admin);
    try {
      const result = await client.callTool({
        name: 'server_download_link',
        arguments: { path: 'jeeves-tools/jeeves-admin.zip' },
      });
      const { url } = JSON.parse(textOf(result)) as { url: string };
      const { pathname, search } = new URL(url);
      expect((await get(`${pathname}${search}`)).status).toBe(200);
    } finally {
      await client.close();
    }
  });
});

describe('what a link opens', () => {
  it('is exactly its file', async () => {
    const link = await linkFor(SESSIONS.admin());
    const other = link.replace(tools.tgz, encodeURIComponent(tools.zip));
    expect((await get(other)).status).toBe(401);
    const unversioned = link.replace(tools.tgz, 'jeeves-tools.tgz');
    expect((await get(unversioned)).status).toBe(401);
  });

  it('answers 404 once the instance has another version and the old one is gone', async () => {
    const link = await linkFor(SESSIONS.admin());
    setAdminPlugin({ ...tools.plugin, file: () => undefined });
    expect((await get(link)).status).toBe(404);
  });

  it('isn’t opened by an upload link’s, a download link’s or a share key, nor the reverse', async () => {
    const { app, rootUrl } = tools.mcp.wire;
    const path = `/jeeves-tools/${tools.tgz}`;
    const link = await linkFor(SESSIONS.admin());
    const query = link.slice(link.indexOf('?'));
    const upload = await call(
      app,
      'POST',
      `/api/upload-link${rootUrl}/new.bin`,
      SESSIONS.admin(),
      { mode: 'create' },
    );
    const file = await get(
      `/api/download-link${rootUrl}/doc.md`,
      SESSIONS.admin(),
    );
    for (const reply of [upload, file])
      expect(
        (await get(`${path}${new URL(String(reply.body.url)).search}`)).status,
      ).toBe(401);
    const share = computePathKey(WIRE_SEEDS.admin, path);
    expect((await get(`${path}?k=${share}`)).status).toBe(401);
    // The reverse: this link's key on the other two routes.
    expect((await get(`/api/raw${rootUrl}/doc.md${query}`)).status).toBe(401);
    expect(
      (
        await call(
          app,
          'PUT',
          `/api/upload${rootUrl}/new.bin${query}`,
          {},
          Buffer.from('x'),
        )
      ).status,
    ).toBe(401);
  });
});

describe('what ends a link (401)', () => {
  it('is its expiry, which can’t be moved', async () => {
    const link = await linkFor(SESSIONS.admin());
    const later = link.replace(/exp=\d+/, (m) => `${m}0`);
    expect((await get(later)).status).toBe(401);
    expect((await get(link.replace(/&exp=\d+/, ''))).status).toBe(401);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Number(/exp=(\d+)/.exec(link)?.[1]) + 1000);
    expect((await get(link)).status).toBe(401);
  });

  it('is a new seed of the credential that made it', async () => {
    const session = await linkFor(SESSIONS.admin());
    const mcp = await linkFor(bearer(MCP_KEYS.admin));
    const key = await linkFor(machine(MACHINE.unscoped));
    setAdmin('mcpSeed', 'rotated-mcp-seed');
    expect((await get(mcp)).status).toBe(401);
    expect((await get(session)).status).toBe(200);
    setAdmin('seed', 'rotated-login-seed');
    expect((await get(session)).status).toBe(401);
    expect((await get(key)).status).toBe(200);
    patchConfig((c) => {
      c.keys.primary = 'rotated-machine-seed';
    });
    expect((await get(key)).status).toBe(401);
  });

  it('is "Revoke all sessions", for a session’s and an MCP key’s', async () => {
    const session = await linkFor(SESSIONS.admin());
    const mcp = await linkFor(bearer(MCP_KEYS.admin));
    const revoked = await call(
      tools.mcp.wire.app,
      'POST',
      '/api/revoke-sessions',
      SESSIONS.admin(),
      { target: 'self', confirmHost: 'wire.test' },
    );
    expect(revoked.status).toBe(200);
    expect((await get(session)).status).toBe(401);
    expect((await get(mcp)).status).toBe(401);
  });

  it('is its issuer losing access, whoever it is', async () => {
    const session = await linkFor(SESSIONS.admin());
    const mcp = await linkFor(bearer(MCP_KEYS.admin));
    const key = await linkFor(machine(MACHINE.unscoped));
    const scopes = { deny: ['/jeeves-tools/**'] };
    setAdmin('scopes', scopes);
    patchConfig((c) => {
      c.keys.primary = { key: WIRE_SEEDS.primary, scopes };
    });
    for (const link of [session, mcp, key])
      expect((await get(link)).status).toBe(401);
  });

  it('is the end of the connection, for a connected app’s', async () => {
    const as = await enableAuthorizationServer(tools.mcp);
    try {
      const { grant, tokens } = await grantFor(as, 'read');
      const link = await linkFor(bearer(tokens.accessToken));
      expect((await get(link)).status).toBe(200);
      // The same person's other app stays connected.
      await grantFor(as, 'read');
      await revokeGrant(as, grant.id, 'insider', WIRE_EMAILS.admin);
      expect((await get(link)).status).toBe(401);
    } finally {
      disableAuthorizationServer(tools.mcp);
    }
  });
});

// Windows has no named roots: its drives are the roots.
describe.skipIf(process.platform === 'win32')(
  'beside a root named jeeves-tools',
  () => {
    it('downloadLink answers for the root’s files, by their own scopes', async () => {
      const { contentDir } = tools.mcp.wire;
      patchConfig((c) => {
        c.roots = { ...(c.roots as object), 'jeeves-tools': contentDir };
        c.insiders[WIRE_EMAILS.scoped].scopes = {
          allow: ['/jeeves-tools/doc.md'],
        };
      });
      const reply = await ask(SESSIONS.elsewhere(), 'doc.md');
      expect(reply.status).toBe(200);
      expect(new URL(String(reply.body.url)).pathname).toBe(
        '/api/raw/jeeves-tools/doc.md',
      );
      expect((await ask(SESSIONS.elsewhere(), 'flow.mmd')).status).toBe(403);
    });
  },
);

it('an insider’s share key is no issuer: it mints no link', async () => {
  const key = machine(computeInsiderKey(WIRE_SEEDS.admin));
  expect((await ask(key)).status).toBe(401);
});
