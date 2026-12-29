import { computeInsiderKey } from '@karmaniverous/jeeves-server-core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { revokeGrant } from './services/authorizationServer/grants.js';
import { setAdminPlugin } from './services/claude/adminPlugin.js';
import { WIRE_EMAILS, WIRE_SEEDS } from './test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  enableAuthorizationServer,
  grantFor,
} from './testing/grantWire.js';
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
  it(
    'is refused without access (403) or an identity (401), for a file not offered (404)',
    {
      meta: {
        harm: 'access',
        catches:
          'Someone without access gets a download link for jeeves-tools.',
      },
    },
    async () => {
      expect((await ask(SESSIONS.noTools())).status).toBe(403);
      expect((await ask(SESSIONS.elsewhere())).status).toBe(403);
      expect((await ask(bearer(TOOLS_MCP.noTools))).status).toBe(403);
      expect((await ask(machine(MACHINE.noTools))).status).toBe(403);
      expect((await ask(machine(MACHINE.internal))).status).toBe(403);
      expect((await ask({})).status).toBe(401);
      expect((await ask(SESSIONS.admin(), 'other.tgz')).status).toBe(404);
      setAdminPlugin(undefined);
      expect((await ask(SESSIONS.admin())).status).toBe(404);
    },
  );
});

describe('what a link opens', () => {
  it(
    'is exactly its file',
    {
      meta: { harm: 'access', catches: 'A link to one file opens others too.' },
    },
    async () => {
      const link = await linkFor(SESSIONS.admin());
      const other = link.replace(tools.tgz, encodeURIComponent(tools.zip));
      expect((await get(other)).status).toBe(401);
      const unversioned = link.replace(tools.tgz, 'jeeves-tools.tgz');
      expect((await get(unversioned)).status).toBe(401);
    },
  );
});

describe('what ends a link (401)', () => {
  it(
    'is its expiry, which can’t be moved',
    {
      meta: {
        harm: 'access',
        catches:
          'A link works after it has expired, or its expiry can be changed.',
      },
    },
    async () => {
      const link = await linkFor(SESSIONS.admin());
      const later = link.replace(/exp=\d+/, (m) => `${m}0`);
      expect((await get(later)).status).toBe(401);
      expect((await get(link.replace(/&exp=\d+/, ''))).status).toBe(401);
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Number(/exp=(\d+)/.exec(link)?.[1]) + 1000);
      expect((await get(link)).status).toBe(401);
    },
  );

  it(
    'is a new seed of the credential that made it',
    {
      meta: {
        harm: 'access',
        catches: 'A link works after the key that made it was replaced.',
      },
    },
    async () => {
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
    },
  );

  it(
    'is "Revoke all sessions", for a session’s and an MCP key’s',
    {
      meta: {
        harm: 'access',
        catches: '"Revoke all sessions" leaves download links working.',
      },
    },
    async () => {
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
    },
  );

  it(
    'is its issuer losing access, whoever it is',
    {
      meta: {
        harm: 'access',
        catches: 'A link works after its maker lost access.',
      },
    },
    async () => {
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
    },
  );

  it(
    'is the end of the connection, for a connected app’s',
    {
      meta: {
        harm: 'access',
        catches: 'A link works after the app that made it was disconnected.',
      },
    },
    async () => {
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
    },
  );
});

it(
  'an insider’s share key is no issuer: it mints no link',
  {
    meta: {
      harm: 'access',
      catches:
        'A share link given to an outsider can make download links for jeeves-tools.',
    },
  },
  async () => {
    const key = machine(computeInsiderKey(WIRE_SEEDS.admin));
    expect((await ask(key)).status).toBe(401);
  },
);
