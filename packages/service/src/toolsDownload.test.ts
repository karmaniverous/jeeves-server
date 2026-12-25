/**
 * The jeeves-tools download through the real app (spec 3.22 Designs 3, 4 and 6): each kind of caller with access to `/jeeves-tools` gets both files and one without gets 403, whatever the caller; no credential, an unknown one or a share link gets 401; a machine key is a bearer token here and nowhere else; the names with and without a version; the files under no other address; and `claude.admin` and the dashboard's `admin`.
 */

import fs from 'node:fs';
import path from 'node:path';

import {
  computeInsiderKey,
  computePathKey,
} from '@karmaniverous/jeeves-server-core';
import { afterEach, describe, expect, it } from 'vitest';

import { getConfig } from './config/index.js';
import {
  type AdminPlugin,
  setAdminPlugin,
} from './services/claude/adminPlugin.js';
import {
  type ClaudePlugin,
  setClaudePlugin,
} from './services/claude/claudePlugin.js';
import { WIRE_EMAILS, WIRE_SEEDS } from './test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  enableAuthorizationServer,
  grantFor,
} from './testing/grantWire.js';
import { DENIED_EMAIL, MCP_KEYS } from './testing/mcpWire.js';
import {
  bearer,
  MACHINE,
  NO_TOOLS_EMAIL,
  sessionOf,
  SESSIONS,
  tools,
  TOOLS_MCP,
  TOOLS_ONLY_EMAIL,
  useToolsFixture,
} from './testing/toolsWire.js';
import { call, type CallHeaders } from './testing/wireCalls.js';
import { fsPathToUrl, getRoots } from './util/platform.js';

useToolsFixture();

const get = (url: string, headers: CallHeaders = {}) =>
  call(tools.mcp.wire.app, 'GET', url, headers);

/** Both files' statuses for a caller, by the names without a version. */
const both = async (headers: CallHeaders) => [
  (await get('/jeeves-tools/jeeves-admin.zip', headers)).status,
  (await get('/jeeves-tools/jeeves-tools.tgz', headers)).status,
];

const inKey = (key: string): CallHeaders => ({ 'x-test-key': key });

describe('who gets the files', () => {
  it.each<[string, () => CallHeaders]>([
    ['a session without scopes', SESSIONS.admin],
    ['a session allowed only /jeeves-tools/**', SESSIONS.toolsOnly],
    ['a session only denied other paths', () => sessionOf(DENIED_EMAIL)],
    ['an MCP key', () => bearer(MCP_KEYS.admin)],
    ['a scoped insider’s MCP key', () => bearer(TOOLS_MCP.toolsOnly)],
    ['a machine key in the address', () => inKey(MACHINE.ci)],
    ['a machine key as a bearer token', () => bearer(MACHINE.ci)],
    ['an unscoped machine key', () => bearer(MACHINE.unscoped)],
  ])('gives both to %s', async (_who, headers) => {
    expect(await both(headers())).toEqual([200, 200]);
  });

  it.each<[string, () => CallHeaders]>([
    ['a session allowed another path', SESSIONS.elsewhere],
    ['a session denied it', SESSIONS.noTools],
    ['an MCP key allowed another path', () => bearer(MCP_KEYS.scoped)],
    ['an MCP key denied it', () => bearer(TOOLS_MCP.noTools)],
    ['a machine key denied it', () => bearer(MACHINE.noTools)],
    [
      'a machine key allowed another path',
      () => inKey(MACHINE.scopedElsewhere),
    ],
    ['the server’s own key', () => bearer(MACHINE.internal)],
    ['the server’s own key in the address', () => inKey(MACHINE.internal)],
  ])('refuses %s (403)', async (_who, headers) => {
    expect(await both(headers())).toEqual([403, 403]);
  });

  it.each<[string, () => CallHeaders]>([
    ['no credential', () => ({})],
    ['an unknown key', () => inKey('0'.repeat(32))],
    ['an unknown bearer token', () => bearer('0'.repeat(32))],
    ['a machine key’s seed', () => bearer(WIRE_SEEDS.primary)],
    [
      'an insider’s share key as a bearer token',
      () => bearer(computeInsiderKey(WIRE_SEEDS.admin)),
    ],
    [
      'an insider’s share key in the address',
      () => inKey(computeInsiderKey(WIRE_SEEDS.admin)),
    ],
    [
      'an insider’s share link for the path',
      () =>
        inKey(
          computePathKey(WIRE_SEEDS.admin, '/jeeves-tools/jeeves-tools.tgz'),
        ),
    ],
    [
      'a machine key’s share link for the path',
      () =>
        inKey(
          computePathKey(WIRE_SEEDS.primary, '/jeeves-tools/jeeves-tools.tgz'),
        ),
    ],
  ])('answers %s with 401', async (_who, headers) => {
    expect(await both(headers())).toEqual([401, 401]);
  });

  it('checks a connected app by its insider’s scopes, at the level read', async () => {
    const as = await enableAuthorizationServer(tools.mcp);
    try {
      const by = async (email: string) =>
        both(bearer((await grantFor(as, 'read', email)).tokens.accessToken));
      expect(await by(WIRE_EMAILS.admin)).toEqual([200, 200]);
      expect(await by(TOOLS_ONLY_EMAIL)).toEqual([200, 200]);
      expect(await by(NO_TOOLS_EMAIL)).toEqual([403, 403]);
    } finally {
      disableAuthorizationServer(tools.mcp);
    }
  });

  it('opens no other file to a caller allowed only /jeeves-tools/**', async () => {
    const file = `/api/raw${tools.mcp.wire.rootUrl}/doc.md`;
    expect((await get(file, inKey(MACHINE.ci))).status).toBe(403);
    expect((await get(file, SESSIONS.toolsOnly())).status).toBe(403);
  });

  it('takes a machine key as a bearer token on no other route', async () => {
    const root = tools.mcp.wire.rootUrl;
    for (const url of [
      `/api/raw${root}/doc.md`,
      `/api/file${root}/doc.md`,
      '/api/drives',
      '/api/download-link/jeeves-tools/jeeves-tools.tgz',
      '/api/claude',
    ])
      expect([url, (await get(url, bearer(MACHINE.unscoped))).status]).toEqual([
        url,
        401,
      ]);
  });
});

describe('the files', () => {
  it('are the versions served now, never cached, named in Content-Disposition', async () => {
    for (const [asked, name, type] of [
      ['jeeves-tools.tgz', tools.tgz, 'application/gzip'],
      ['jeeves-admin.zip', tools.zip, 'application/zip'],
    ]) {
      const res = await tools.mcp.wire.app.inject({
        url: `/jeeves-tools/${asked}`,
        headers: SESSIONS.admin(),
      });
      expect(res.rawPayload).toEqual(
        fs.readFileSync(tools.plugin.file(asked)?.path ?? ''),
      );
      expect(res.headers).toMatchObject({
        'content-type': type,
        'cache-control': 'private, no-store',
        'content-disposition': `attachment; filename="${name}"`,
        'content-length': String(res.rawPayload.length),
      });
      const versioned = await get(
        `/jeeves-tools/${encodeURIComponent(name)}`,
        SESSIONS.admin(),
      );
      expect(versioned.raw).toEqual(res.rawPayload);
    }
  });

  it('answer 404 for a version not served, any other name, and with nothing offered', async () => {
    const status = async (file: string) =>
      (await get(`/jeeves-tools/${file}`, SESSIONS.admin())).status;
    expect(await status('jeeves-tools-0.0.1.tgz')).toBe(404);
    expect(await status('build.json')).toBe(404);
    setAdminPlugin(undefined);
    expect(await status('jeeves-tools.tgz')).toBe(404);
  });

  it('have no address under /claude/, and aren’t readable by a caller whose scopes miss the cache', async () => {
    for (const name of [tools.zip, tools.tgz])
      expect(
        (await get(`/claude/${encodeURIComponent(name)}`, SESSIONS.admin()))
          .status,
      ).toBe(404);
    const cached = fsPathToUrl(
      path.join(tools.mcp.wire.dir, 'queue.jsonl.claude-admin'),
      getRoots(getConfig().roots),
    );
    expect((await get(`/api/path${cached}`, SESSIONS.admin())).status).toBe(
      200,
    );
    expect((await get(`/api/path${cached}`, SESSIONS.toolsOnly())).status).toBe(
      403,
    );
  });
});

describe('what the instance says', () => {
  const STATUS = {
    publicHost: 'wire.test',
    marketplaceUrl: 'https://wire.test/claude/marketplace.json',
    plugin: { name: 'wire-test', version: '1' },
    skills: { name: 'jeeves-skills', version: '1' },
  };
  const served: ClaudePlugin = {
    regenerate: () => Promise.resolve(),
    status: () => STATUS,
    marketplace: () => undefined,
    zipPath: () => undefined,
    served: () => undefined,
    lastError: () => undefined,
  };
  afterEach(() => {
    setClaudePlugin(undefined);
  });

  const dashboardAdmin = async (headers: CallHeaders) =>
    (await get('/api/claude', headers)).body.admin;
  const ERROR = { code: 'X', message: 'why', at: '2026-12-25T00:00:00.000Z' };
  const failing = (offered: boolean): AdminPlugin => ({
    ...tools.plugin,
    ...(offered ? {} : { served: () => undefined }),
    lastError: () => ERROR,
  });

  it('puts claude.admin in /status while it is offered', async () => {
    setClaudePlugin(served);
    expect((await get('/status')).body.claude).toEqual({
      ...STATUS,
      admin: tools.plugin.status(),
    });
    setAdminPlugin(undefined);
    expect((await get('/status')).body.claude).toEqual(STATUS);
  });

  it('tells the page’s insiders with access, and gives the others no hint', async () => {
    const admin = { served: tools.plugin.served() };
    expect(await dashboardAdmin(SESSIONS.admin())).toEqual(admin);
    expect(await dashboardAdmin(SESSIONS.toolsOnly())).toEqual(admin);
    for (const session of [SESSIONS.noTools(), SESSIONS.elsewhere()]) {
      const { body } = await get('/api/claude', session);
      expect(body).toHaveProperty('served');
      expect(body).not.toHaveProperty('admin');
    }
  });

  it('tells administrators only of an error', async () => {
    setAdminPlugin(failing(true));
    const served = tools.plugin.served();
    expect(await dashboardAdmin(SESSIONS.admin())).toEqual({
      served,
      error: ERROR,
    });
    expect(await dashboardAdmin(SESSIONS.toolsOnly())).toEqual({ served });
    setAdminPlugin(failing(false));
    expect(await dashboardAdmin(SESSIONS.admin())).toEqual({
      served: null,
      error: ERROR,
    });
    expect(await dashboardAdmin(SESSIONS.toolsOnly())).toBeUndefined();
  });

  it('says nothing when jeeves-tools isn’t installed', async () => {
    setAdminPlugin(undefined);
    expect(await dashboardAdmin(SESSIONS.admin())).toBeUndefined();
  });
});
