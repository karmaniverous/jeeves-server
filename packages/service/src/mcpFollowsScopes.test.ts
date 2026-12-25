/**
 * Over MCP an insider reaches exactly what the same person's browser session reaches (3.22 Design 8; Decisions 214, 215), through the real app: an unscoped insider reads, edits, lists and resolves everything the roots hold, the server's config file included; an insider with scopes gets what they allow and nothing more or less. An `mcp.scopes` still in the config limits nobody.
 */

import fs from 'node:fs';
import path from 'node:path';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { getConfig } from './config/index.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import { patchConfig } from './testing/grantWire.js';
import {
  DENIED_EMAIL,
  jsonBody,
  MCP_KEYS,
  type McpWire,
  startMcpWire,
} from './testing/mcpWire.js';
import { sha256Of } from './util/fileSha256.js';

let mcp: McpWire;

beforeAll(async () => {
  mcp = await startMcpWire();
});

afterEach(() => {
  mcp.apply();
});

afterAll(async () => {
  await mcp.wire.close();
});

const viaMcp = (key: string) => ({ authorization: `Bearer ${key}` });
const viaBrowser = (email: string) => ({
  cookie: `jeeves_session=${createSessionCookie(email, WIRE_SESSION_SECRET)}`,
});

/** The status of a GET. */
const statusOf = async (url: string, headers: Record<string, string>) =>
  (await mcp.wire.app.inject({ url, headers })).statusCode;

/** Every path worth asking about: the corpus's and the server's own files. */
const paths = () => [
  `${mcp.wire.rootUrl}/public/shared.md`,
  `${mcp.wire.rootUrl}/doc.md`,
  `${mcp.wire.rootUrl}/private/secret.md`,
  mcp.configUrl,
  mcp.diagramCacheUrl,
];

describe('an MCP key reaches what the same browser session reaches', () => {
  it.each([
    [
      'an unscoped insider: everything',
      MCP_KEYS.admin,
      WIRE_EMAILS.admin,
      [200, 200, 200, 200, 200],
    ],
    [
      'an insider allowed one folder: that folder',
      MCP_KEYS.scoped,
      WIRE_EMAILS.scoped,
      [200, 403, 403, 403, 403],
    ],
    [
      'an insider denied some paths: the rest',
      MCP_KEYS.denied,
      DENIED_EMAIL,
      [200, 200, 403, 403, 403],
    ],
  ])('%s', async (_who, key, email, expected) => {
    // A folder is browsed; the listing and metadata route takes files too.
    for (const route of ['/api/path', '/api/link-info']) {
      const urls = paths().map((p) => `${route}${p}`);
      const ask = (headers: Record<string, string>) =>
        Promise.all(urls.map((url) => statusOf(url, headers)));
      expect([route, await ask(viaMcp(key))]).toEqual([route, expected]);
      expect([route, await ask(viaBrowser(email))]).toEqual([route, expected]);
    }
  });
});

describe("an unscoped insider's MCP key on the server's config file", () => {
  it('reads it, whole and raw, and resolves its path', async () => {
    const text = fs.readFileSync(getConfig().configPath, 'utf8');
    const headers = viaMcp(MCP_KEYS.admin);
    const file = await mcp.wire.app.inject({
      url: `/api/file${mcp.configUrl}`,
      headers,
    });
    expect(jsonBody<{ content: string }>(file).content).toBe(text);
    const raw = await mcp.wire.app.inject({
      url: `/api/raw${mcp.configUrl}`,
      headers,
    });
    expect(raw.body).toBe(text);
    const fsPath = encodeURIComponent(getConfig().configPath);
    expect(await statusOf(`/api/resolve-path?fsPath=${fsPath}`, headers)).toBe(
      200,
    );
  });

  it('reads the OAuth credentials folder, and sees both in listings', async () => {
    const dir = path.join(mcp.wire.dir, 'oauth');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'token.json'), '{"refresh":"t"}');
    const headers = viaMcp(MCP_KEYS.admin);
    const base = mcp.diagramCacheUrl.slice(
      0,
      mcp.diagramCacheUrl.lastIndexOf('/'),
    );
    expect(await statusOf(`/api/file${base}/oauth/token.json`, headers)).toBe(
      200,
    );
    const listed = async (url: string) => {
      const res = await mcp.wire.app.inject({
        url: `/api/path${url}`,
        headers,
      });
      return jsonBody<{ entries: { name: string }[] }>(res).entries?.map(
        (e) => e.name,
      );
    };
    expect(await listed(`${base}/oauth`)).toContain('token.json');
    expect(await listed(mcp.configDirUrl)).toContain(
      path.basename(getConfig().configPath),
    );
  });

  it('edits it over the version it read', async () => {
    const { configPath } = getConfig();
    const text = fs.readFileSync(configPath, 'utf8');
    const edit = (key: string) =>
      mcp.wire.app.inject({
        method: 'POST',
        url: `/api/edit-file${mcp.configUrl}`,
        headers: viaMcp(key),
        payload: {
          edits: [{ oldText: '"Wire"', newText: '"Edited"' }],
          expectedSha256: sha256Of(text),
        },
      });
    expect((await edit(MCP_KEYS.scoped)).statusCode).toBe(403);
    expect((await edit(MCP_KEYS.denied)).statusCode).toBe(403);
    expect(fs.readFileSync(configPath, 'utf8')).toBe(text);
    expect((await edit(MCP_KEYS.admin)).statusCode).toBe(200);
    expect(fs.readFileSync(configPath, 'utf8')).toBe(
      text.replace('"Wire"', '"Edited"'),
    );
  });

  it('replaces it by an upload over the version it read', async () => {
    const { configPath } = getConfig();
    const text = fs.readFileSync(configPath, 'utf8');
    const upload = (key: string) =>
      mcp.wire.app.inject({
        method: 'PUT',
        url: `/api/upload${mcp.configUrl}?replace=1&expectedSha256=${sha256Of(text)}`,
        headers: {
          ...viaMcp(key),
          'content-type': 'application/octet-stream',
        },
        payload: Buffer.from(`${text}\n`),
      });
    expect((await upload(MCP_KEYS.scoped)).statusCode).toBe(403);
    expect(fs.readFileSync(configPath, 'utf8')).toBe(text);
    expect((await upload(MCP_KEYS.admin)).statusCode).toBe(200);
    expect(fs.readFileSync(configPath, 'utf8')).toBe(`${text}\n`);
  });

  it('stays no admin: the config routes refuse it', async () => {
    expect(await statusOf('/config', viaMcp(MCP_KEYS.admin))).toBe(403);
  });
});

it('an mcp.scopes still in the config limits nobody (Decision 215)', async () => {
  const secret = `/api/file${mcp.wire.rootUrl}/private/secret.md`;
  patchConfig({ mcp: { scopes: { deny: ['/**'] } } });
  expect(getConfig().deprecatedSettings).toHaveLength(1);
  expect(await statusOf(secret, viaMcp(MCP_KEYS.admin))).toBe(200);
  // Changes still apply, and the setting stays in the file until deleted.
  const applied = await mcp.wire.app.inject({
    method: 'POST',
    url: '/config/apply',
    headers: viaBrowser(WIRE_EMAILS.admin),
    payload: { patch: { eventTimeoutMs: 1000 } },
  });
  expect(applied.statusCode).toBe(200);
  expect(getConfig().eventTimeoutMs).toBe(1000);
  // Both replies name it to the administrator.
  const deprecatedSettings = [
    expect.objectContaining({ key: 'mcp.scopes' }) as unknown,
  ];
  expect(applied.json()).toMatchObject({ config: { deprecatedSettings } });
  const running = await mcp.wire.app.inject({
    url: '/config',
    headers: viaBrowser(WIRE_EMAILS.admin),
  });
  expect(running.json()).toMatchObject({ deprecatedSettings });
});
