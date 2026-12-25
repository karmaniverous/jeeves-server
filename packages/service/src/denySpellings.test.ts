/**
 * A deny rule of an insider's scopes holds over MCP for every spelling of a denied path (review of PR #330): doubled separators, a link inside a root that leads to a denied folder, and on Windows an NTFS stream suffix, a trailing dot and an 8.3 short name. Scope checks compare the path the request resolves to, not only the string it spells.
 */

import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { getConfig } from './config/index.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import {
  jsonBody,
  MCP_KEYS,
  type McpWire,
  startMcpWire,
} from './testing/mcpWire.js';
import { getRoots, rootUrlOf } from './util/platform.js';

let mcp: McpWire;
let configPath: string;

beforeAll(async () => {
  mcp = await startMcpWire();
  configPath = getConfig().configPath;
});

afterAll(async () => {
  await mcp.wire.close();
});

const DENIED_MCP = { authorization: `Bearer ${MCP_KEYS.denied}` };
const WINDOWS = process.platform === 'win32';

/**
 * Send a request with the MCP key of the insider denied the config file.
 *
 * @param url - The URL.
 * @param method - The method.
 * @returns Status and error code.
 */
async function send(url: string, method: 'GET' | 'PUT' = 'GET') {
  const res = await mcp.wire.app.inject({
    method,
    url,
    headers: DENIED_MCP,
    ...(method === 'PUT' ? { payload: { content: '{}' } } : {}),
  });
  return [res.statusCode, jsonBody<{ code: string }>(res).code] as const;
}

const DENIED = [403, 'SERVER_OUT_OF_SCOPE'] as const;

/** The config file's folder and name, as browse path parts. */
const configParts = () => {
  const at = mcp.configUrl.lastIndexOf('/');
  return [mcp.configUrl.slice(0, at), mcp.configUrl.slice(at + 1)] as const;
};

describe('every spelling of a denied path is denied', () => {
  it('a doubled separator before the file (read and write)', async () => {
    const [dir, file] = configParts();
    expect(await send(`/api/raw${dir}//${file}`)).toEqual(DENIED);
    expect(await send(`/api/file${dir}//${file}`, 'PUT')).toEqual(DENIED);
    expect(fs.readFileSync(configPath, 'utf8')).not.toBe('{}');
  });

  it('a doubled separator before a denied folder (navigation)', async () => {
    const doubled = mcp.diagramCacheUrl.replace(/\/([^/]+)$/, '//$1');
    expect(await send(`/api/path${doubled}`)).toEqual(DENIED);
  });

  it('resolvePath of a file system path with a doubled separator', async () => {
    const sep = WINDOWS ? '\\\\' : '//';
    const fsPath = path.dirname(configPath) + sep + path.basename(configPath);
    expect(
      await send(`/api/resolve-path?fsPath=${encodeURIComponent(fsPath)}`),
    ).toEqual(DENIED);
  });

  it('a link inside a root that leads to the folder of the config file', async () => {
    const link = path.join(mcp.wire.contentDir, 'config-link');
    fs.symlinkSync(path.dirname(configPath), link, 'junction');
    try {
      const url = rootUrlOf(link, getRoots(getConfig().roots))!;
      expect(await send(`/api/raw${url}/config.json`)).toEqual(DENIED);
      // The folder itself isn't denied: it lists, without the config file.
      const listing = await mcp.wire.app.inject({
        url: `/api/path${url}`,
        headers: DENIED_MCP,
      });
      expect(listing.statusCode).toBe(200);
      expect(
        listing
          .json<{ entries: { name: string }[] }>()
          .entries.map((e) => e.name),
      ).not.toContain('config.json');
    } finally {
      // Removes the link only, never what it leads to.
      fs.rmSync(link, { force: true });
    }
  });

  it.skipIf(!WINDOWS)(
    // NTFS stream names and trailing dots exist only on Windows.
    'an NTFS stream suffix or a trailing dot (Windows)',
    async () => {
      const [dir, file] = configParts();
      expect(await send(`/api/raw${dir}/${file}%3A%3A%24DATA`)).toEqual(DENIED);
      // Node opens no file through a trailing dot or space: never served.
      expect((await send(`/api/raw${dir}/${file}.`))[0]).not.toBe(200);
      expect((await send(`/api/raw${dir}/${file}%20`))[0]).not.toBe(200);
    },
  );

  it.skipIf(!WINDOWS)(
    // 8.3 short names exist only on Windows.
    'an 8.3 short name (Windows)',
    async (context) => {
      const [dir] = configParts();
      const short = path.join(path.dirname(configPath), 'CONFIG~1.JSO');
      // Skipped explicitly on a volume that doesn't generate short names.
      context.skip(!fs.existsSync(short), 'no 8.3 names on this volume');
      expect(await send(`/api/raw${dir}/CONFIG~1.JSO`)).toEqual(DENIED);
    },
  );
});

describe('a link inside an allowed folder still works for a scoped caller', () => {
  it("serves a file through a link inside the scoped insider's allowed folder", async () => {
    const link = path.join(mcp.wire.contentDir, 'public', 'elsewhere');
    fs.symlinkSync(path.join(mcp.wire.contentDir, 'sub dir'), link, 'junction');
    try {
      const linkUrl = rootUrlOf(link, getRoots(getConfig().roots))!;
      const url = `/api/file${linkUrl}/inner.md`;
      const cookie = `jeeves_session=${createSessionCookie(WIRE_EMAILS.scoped, WIRE_SESSION_SECRET)}`;
      const session = await mcp.wire.app.inject({ url, headers: { cookie } });
      expect(session.statusCode).toBe(200);
      const key = await mcp.wire.app.inject({
        url,
        headers: { authorization: `Bearer ${MCP_KEYS.scoped}` },
      });
      expect(key.statusCode).toBe(200);
    } finally {
      // Removes the link only, never what it leads to.
      fs.rmSync(link, { force: true });
    }
  });
});
