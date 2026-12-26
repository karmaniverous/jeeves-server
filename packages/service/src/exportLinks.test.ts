/**
 * Links to exports through the real app (Decision 232): `downloadLink` with a `format` mints one for a file, a folder or a diagram, within the caller's scopes, and logs it; the link downloads that path in that format with no other credential, as its maker stands now, until it expires or its maker's credential or access ends; it opens nothing else, and no other link is one.
 */

import fs from 'node:fs';
import path from 'node:path';

import { textOf } from '@karmaniverous/jeeves/mcp/testing';
import { computePathKey } from '@karmaniverous/jeeves-server-core';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { revokeGrant } from './services/authorizationServer/grants.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from './test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  enableAuthorizationServer,
  grantFor,
} from './testing/grantWire.js';
import { bearer, connectMcp } from './testing/mcpClient.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';
import { type ConfigFile, patchConfig } from './testing/uploadWire.js';
import {
  adminSession,
  call,
  type CallHeaders,
  MACHINE_KEY,
} from './testing/wireCalls.js';

let mcp: McpWire;
let root: string;

beforeAll(async () => {
  mcp = await startMcpWire();
  root = mcp.wire.rootUrl;
});
beforeEach(() => {
  mcp.wire.reset();
  mcp.apply();
  fs.writeFileSync(path.join(mcp.wire.contentDir, 'public', 'd.puml'), 'x');
  fs.writeFileSync(path.join(mcp.wire.contentDir, 'public', 'd.mmd'), 'x');
});
afterEach(() => {
  vi.useRealTimers();
});
afterAll(async () => {
  await mcp.wire.close();
});

const get = (url: string, headers: CallHeaders = {}) =>
  call(mcp.wire.app, 'GET', url, headers);

const ask = (headers: CallHeaders, rel: string, format: string) =>
  get(`/api/download-link${root}/${rel}?format=${format}`, headers);

/** A link's path and query, minted for a caller. */
async function linkFor(headers: CallHeaders, rel = 'public', format = 'zip') {
  const reply = await ask(headers, rel, format);
  expect(reply.status).toBe(200);
  const { pathname, search } = new URL(String(reply.body.url));
  return `${pathname}${search}`;
}

const ADMIN = bearer(MCP_KEYS.admin);
const SCOPED = bearer(MCP_KEYS.scoped);
const scopedSession = () => ({
  cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS.scoped, WIRE_SESSION_SECRET)}`,
});

describe('minting', () => {
  it.each([
    ['public/shared.md', 'pdf', 'export'],
    ['public/shared.md', 'docx', 'export'],
    ['public', 'tar', 'export'],
    ['public/d.mmd', 'png', 'mermaid-export'],
    ['public/d.puml', 'svg', 'plantuml-export'],
  ])('links %s as %s on its own route', async (rel, format, route) => {
    const link = await linkFor(SCOPED, rel, format);
    expect(link).toMatch(/&k=[0-9a-f]{32}&exp=\d+$/);
    expect(link.split('&k=')[0]).toBe(
      `/api/${route}${root}/${rel}?format=${format}`,
    );
  });

  it('logs the link with its format', async () => {
    await linkFor(ADMIN, 'public/shared.md', 'pdf');
    const events = await get('/api/events?limit=100', adminSession());
    expect(events.raw.toString()).toContain(
      `"path":"${root}/public/shared.md","format":"pdf"`,
    );
  });

  it('names the formats a path has when asked for another (400)', async () => {
    const folder = await ask(ADMIN, 'public', 'pdf');
    expect([folder.status, folder.code]).toEqual([
      400,
      'SERVER_EXPORT_UNSUPPORTED',
    ]);
    expect(folder.body.message).toContain('zip, tar');
    const image = await ask(ADMIN, 'image.png', 'pdf');
    expect([image.status, image.code]).toEqual([
      400,
      'SERVER_EXPORT_UNSUPPORTED',
    ]);
    expect(image.body.message).toContain('leave format out');
  });

  it('needs the watcher only for a PDF or DOCX (502 while it is away)', async () => {
    fs.writeFileSync(
      path.join(mcp.wire.contentDir, 'public', 'data.json'),
      '{}',
    );
    const outcome = async (format: string) => {
      const reply = await ask(ADMIN, 'public/data.json', format);
      return [reply.status, reply.code];
    };
    expect(await outcome('pdf')).toEqual([502, 'SERVER_WATCHER_UNAVAILABLE']);
    expect(await outcome('zip')).toEqual([400, 'SERVER_EXPORT_UNSUPPORTED']);
  });

  it('is refused for a missing path, outside the scopes and to a share key', async () => {
    expect((await ask(ADMIN, 'none.md', 'pdf')).status).toBe(404);
    expect((await ask(SCOPED, 'private', 'zip')).code).toBe(
      'SERVER_OUT_OF_SCOPE',
    );
    expect((await ask({}, 'public', 'zip')).status).toBe(401);
    const k = computePathKey(WIRE_SEEDS.admin, `${root}/public`);
    expect((await ask({ 'x-test-key': k }, 'public', 'zip')).status).toBe(403);
  });

  it('works over MCP with server_download_link', async () => {
    const client = await connectMcp(mcp.wire.app, MCP_KEYS.scoped);
    try {
      const result = await client.callTool({
        name: 'server_download_link',
        arguments: { path: `${root.slice(1)}/public`, format: 'zip' },
      });
      const { url } = JSON.parse(textOf(result)) as { url: string };
      const { pathname, search } = new URL(url);
      expect((await get(`${pathname}${search}`)).status).toBe(200);
    } finally {
      await client.close();
    }
  });
});

describe('using a link', () => {
  it.each<[string, () => CallHeaders]>([
    ['an MCP key', () => SCOPED],
    ['a session', scopedSession],
    ['a machine key', () => MACHINE_KEY],
  ])('downloads the folder for a link made with %s', async (_who, headers) => {
    const link = await linkFor(headers());
    for (let i = 0; i < 2; i++) {
      const reply = await get(link);
      expect(reply.status).toBe(200);
      expect(reply.raw.toString('latin1')).toContain('shared.md');
    }
    // A cloud environment's header beside it changes nothing.
    expect((await get(link, { 'x-jeeves-event-key': 'old' })).status).toBe(200);
  });

  it('opens for someone signed in who may not open the path', async () => {
    const link = await linkFor(ADMIN, 'private');
    expect((await get(link, scopedSession())).status).toBe(200);
    // An MCP key answers for itself (Decision 59).
    expect((await get(link, SCOPED)).status).toBe(403);
    // Nor does it open for them once its maker may not open the path.
    patchConfig((c: ConfigFile) => {
      c.insiders[WIRE_EMAILS.admin].scopes = { deny: [`${root}/private/**`] };
    });
    expect((await get(link, scopedSession())).status).toBe(403);
  });

  it('holds only what its maker may read', async () => {
    const link = await linkFor(bearer(MCP_KEYS.denied), '');
    const zip = (await get(link)).raw.toString('latin1');
    expect(zip).toContain('public/shared.md');
    expect(zip).not.toContain('private/');
  });

  it('opens no other path, format or route', async () => {
    const link = await linkFor(ADMIN);
    for (const other of [
      link.replace('/public?', '/public/deeper?'),
      link.replace('/public?', '/private?'),
      link.replace('format=zip', 'format=tar'),
      link.replace('format=zip&', ''),
      link.replace('format=zip', 'format=zip&format=zip'),
      link.replace(/exp=\d+/, (e) => `${e}0`),
      link.replace('/api/export/', '/api/path/'),
      link.replace('/api/export/', '/api/raw/'),
    ]) {
      expect(other).not.toBe(link);
      expect([other, (await get(other)).status]).toEqual([other, 401]);
    }
  });

  it("is not opened by a file's download link, by its maker or an app's", async () => {
    const swapped = async (headers: CallHeaders) => {
      const reply = await get(
        `/api/download-link${root}/public/shared.md`,
        headers,
      );
      const { pathname, search } = new URL(String(reply.body.url));
      expect((await get(`${pathname}${search}`)).status).toBe(200);
      return Promise.all(
        ['/api/export/', '/api/file/', '/api/path/'].map(
          async (route) =>
            (
              await get(
                `${pathname.replace('/api/raw/', route)}${search}&format=pdf`,
              )
            ).status,
        ),
      );
    };
    expect(await swapped(ADMIN)).toEqual([401, 401, 401]);
    const as = await enableAuthorizationServer(mcp);
    try {
      const { tokens } = await grantFor(as, 'read');
      expect(await swapped(bearer(tokens.accessToken))).toEqual([
        401, 401, 401,
      ]);
    } finally {
      disableAuthorizationServer(mcp);
    }
  });

  it('ends at its expiry', async () => {
    const link = await linkFor(ADMIN);
    vi.useFakeTimers({
      now: Date.now() + 61 * 60_000,
      toFake: ['Date'],
    });
    expect((await get(link)).status).toBe(401);
  });

  it("ends with its maker's credential", async () => {
    const link = await linkFor(ADMIN);
    patchConfig((c: ConfigFile) => {
      c.insiders[WIRE_EMAILS.admin].mcpSeed = 'another';
    });
    expect((await get(link)).status).toBe(401);
  });

  it("ends with its maker's access to the path", async () => {
    const link = await linkFor(ADMIN);
    patchConfig((c: ConfigFile) => {
      c.insiders[WIRE_EMAILS.admin].scopes = { deny: [`${root}/public/**`] };
    });
    expect((await get(link)).status).toBe(403);
  });

  it('leaves share keys working on the exports', async () => {
    const k = computePathKey(WIRE_SEEDS.admin, `${root}/public`);
    // Admitted as an outsider, who gets no archive.
    expect(
      (await get(`/api/export${root}/public?format=zip&k=${k}`)).code,
    ).toBe('SERVER_INSIDER_REQUIRED');
  });

  it('ends with the app connection it was made through', async () => {
    const as = await enableAuthorizationServer(mcp);
    try {
      const { grant, tokens } = await grantFor(as, 'read');
      const link = await linkFor(bearer(tokens.accessToken));
      expect((await get(link)).status).toBe(200);
      await revokeGrant(as, grant.id, 'insider', WIRE_EMAILS.admin);
      expect((await get(link)).status).toBe(401);
    } finally {
      disableAuthorizationServer(mcp);
    }
  });
});
