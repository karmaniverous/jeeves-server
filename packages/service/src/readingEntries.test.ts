/**
 * `fileImage`, `downloadLink` and `guide` through the real access hook (Decisions 42, 43, 47, 48, 50, 71, 72): images come back as themselves with their real type up to `mcp.maxImageBytes`, anything else is 415 naming `downloadLink`; a download link is an expiring single-file share link on the raw route, signed with the caller's seed, logged, and ended by Rotate share key; no share credential mints one; scopes and the MCP fence hold; `guide` serves the MCP guide to any identity.
 */

import fs from 'node:fs';
import path from 'node:path';

import { platformContent } from '@karmaniverous/jeeves/content';
import {
  computeInsiderKey,
  computeOutsiderKeyWithExpiry,
  computePathKey,
} from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { serverGuide } from './services/mcpContent.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from './test/wire/wireFixture.js';
import {
  dropPublicOrigin,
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

const ADMIN_MCP = { authorization: `Bearer ${MCP_KEYS.admin}` };
const SCOPED_MCP = { authorization: `Bearer ${MCP_KEYS.scoped}` };
const adminSession = () => ({
  cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`,
});
const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MiB = 1024 * 1024;

/** The guide as the route serves it, its content warnings dropped. */
const mcpGuideText = () => serverGuide({ info() {}, warn() {} });

/** Write a file under the content root. */
const put = (rel: string, bytes: Buffer | string) => {
  const file = path.join(mcp.wire.contentDir, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, bytes);
};

/** GET with headers: status, code, message and the reply. */
async function get(url: string, headers: Record<string, string> = {}) {
  const res = await mcp.wire.app.inject({ method: 'GET', url, headers });
  const json = String(res.headers['content-type']).includes('json')
    ? res.json<{ code?: string; message?: string }>()
    : {};
  return {
    status: res.statusCode,
    code: json.code,
    message: json.message,
    res,
  };
}

describe('fileImage', () => {
  it('answers an image with its real type, whatever its name says', async () => {
    const png = fs.readFileSync(path.join(mcp.wire.contentDir, 'image.png'));
    put('disguised.jpg', png);
    for (const name of ['image.png', 'disguised.jpg']) {
      const { status, res } = await get(`/api/image${root}/${name}`, ADMIN_MCP);
      expect(status).toBe(200);
      expect(res.headers['content-type']).toBe('image/png');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.rawPayload.equals(png)).toBe(true);
    }
  });

  it('refuses anything else with 415 naming downloadLink', async () => {
    const r = await get(`/api/image${root}/report.pdf`, ADMIN_MCP);
    expect([r.status, r.code]).toEqual([415, 'SERVER_UNSUPPORTED_MEDIA']);
    expect(r.message).toContain('downloadLink');
  });

  it('answers up to mcp.maxImageBytes and refuses more with 413', async () => {
    put('max.png', Buffer.concat([PNG_HEAD, Buffer.alloc(5 * MiB - 8)]));
    put('over.png', Buffer.concat([PNG_HEAD, Buffer.alloc(5 * MiB - 7)]));
    expect((await get(`/api/image${root}/max.png`, ADMIN_MCP)).status).toBe(
      200,
    );
    const over = await get(`/api/image${root}/over.png`, ADMIN_MCP);
    expect([over.status, over.code]).toEqual([413, 'SERVER_TOO_LARGE']);
    expect(over.message).toContain('downloadLink');
  });

  it('refuses a folder (400) and keeps scopes and the MCP fence', async () => {
    put('private/pic.png', PNG_HEAD);
    put('public/pic.png', PNG_HEAD);
    expect((await get(`/api/image${root}/public`, ADMIN_MCP)).code).toBe(
      'SERVER_NOT_A_FILE',
    );
    expect(
      (await get(`/api/image${root}/private/pic.png`, ADMIN_MCP)).status,
    ).toBe(403);
    expect((await get(`/api/image${root}/image.png`, SCOPED_MCP)).status).toBe(
      403,
    );
    expect(
      (await get(`/api/image${root}/public/pic.png`, SCOPED_MCP)).status,
    ).toBe(200);
  });

  it('takes a share credential for the image (a content entry)', async () => {
    const k = computePathKey(WIRE_SEEDS.admin, `${root}/image.png`);
    expect((await get(`/api/image${root}/image.png?k=${k}`)).status).toBe(200);
  });
});

describe('downloadLink', () => {
  it('signs an expiring raw download link with the login seed, which works without a key', async () => {
    const before = Date.now();
    const { status, res } = await get(
      `/api/download-link${root}/report.pdf`,
      ADMIN_MCP,
    );
    expect(status).toBe(200);
    const { url, exp } = res.json<{ url: string; exp: string }>();
    expect(Number(exp)).toBeGreaterThanOrEqual(before + 60 * 60_000);
    expect(Number(exp)).toBeLessThanOrEqual(Date.now() + 60 * 60_000);
    const key = computeOutsiderKeyWithExpiry(
      WIRE_SEEDS.admin,
      `${root}/report.pdf`,
      exp,
    );
    expect(url).toBe(
      `https://wire.test/api/raw${root}/report.pdf?k=${key}&exp=${exp}&download=1`,
    );

    const file = await get(url.slice('https://wire.test'.length));
    expect(file.status).toBe(200);
    expect(String(file.res.headers['content-disposition'])).toMatch(
      /^attachment/,
    );
    expect(
      file.res.rawPayload.equals(
        fs.readFileSync(path.join(mcp.wire.contentDir, 'report.pdf')),
      ),
    ).toBe(true);
  });

  it("signs a machine key's link with its own seed", async () => {
    const k = computeInsiderKey(WIRE_SEEDS.primary);
    const { res } = await get(`/api/download-link${root}/report.pdf?k=${k}`);
    const { url, exp } = res.json<{ url: string; exp: string }>();
    expect(url).toContain(
      computeOutsiderKeyWithExpiry(
        WIRE_SEEDS.primary,
        `${root}/report.pdf`,
        exp,
      ),
    );
  });

  it('logs download_link_issued with who, which path and the expiry', async () => {
    const { res } = await get(
      `/api/download-link${root}/report.pdf`,
      ADMIN_MCP,
    );
    const { exp } = res.json<{ exp: string }>();
    const events = await get('/api/events', adminSession());
    expect(JSON.stringify(events.res.json())).toContain(
      JSON.stringify({
        kind: 'download_link_issued',
        actor: WIRE_EMAILS.admin,
        path: `${root}/report.pdf`,
        exp,
      }).slice(1, -1),
    );
  });

  it('stops working when the insider rotates their share key', async () => {
    const { res } = await get(
      `/api/download-link${root}/report.pdf`,
      ADMIN_MCP,
    );
    const link = res
      .json<{ url: string }>()
      .url.slice('https://wire.test'.length);
    const rotated = await mcp.wire.app.inject({
      method: 'POST',
      url: '/api/rotate-key',
      headers: adminSession(),
    });
    expect(rotated.statusCode).toBe(200);
    expect((await get(link)).status).not.toBe(200);
  });

  it('refuses a folder (400), a missing file (404) and a share credential (403)', async () => {
    expect(
      (await get(`/api/download-link${root}/public`, ADMIN_MCP)).code,
    ).toBe('SERVER_NOT_A_FILE');
    expect(
      (await get(`/api/download-link${root}/none.pdf`, ADMIN_MCP)).status,
    ).toBe(404);
    const k = computePathKey(WIRE_SEEDS.admin, `${root}/report.pdf`);
    expect(
      (await get(`/api/download-link${root}/report.pdf?k=${k}`)).status,
    ).toBe(403);
  });

  it('keeps scopes and the MCP fence', async () => {
    expect(
      (await get(`/api/download-link${root}/private/secret.md`, ADMIN_MCP))
        .status,
    ).toBe(403);
    expect(
      (await get(`/api/download-link${root}/report.pdf`, SCOPED_MCP)).status,
    ).toBe(403);
    expect(
      (await get(`/api/download-link${root}/public/shared.md`, SCOPED_MCP))
        .status,
    ).toBe(200);
  });

  it('answers 501 when no public origin is known', async () => {
    dropPublicOrigin();
    const r = await get(`/api/download-link${root}/report.pdf`, ADMIN_MCP);
    expect([r.status, r.code]).toEqual([501, 'SERVER_NOT_CONFIGURED']);
  });
});

describe('guide', () => {
  it('serves the MCP guide as Markdown to an MCP key, a scoped one and a session', async () => {
    const guide = await mcpGuideText();
    for (const headers of [ADMIN_MCP, SCOPED_MCP, adminSession()]) {
      const { status, res } = await get('/api/guide', headers);
      expect(status).toBe(200);
      expect(res.headers['content-type']).toMatch(/^text\/markdown/);
      expect(res.body).toBe(guide);
    }
  });

  it("reads the installed packages' parts at runtime: the global jeeves' platform part wins", async () => {
    const { res } = await get('/api/guide', ADMIN_MCP);
    expect(res.body).toContain('## Destructive calls (test global jeeves)');
    expect(res.body).not.toContain(
      platformContent.destructiveConfirmation.trim(),
    );
  });

  it('needs an identity', async () => {
    expect((await get('/api/guide')).status).toBe(401);
  });
});
