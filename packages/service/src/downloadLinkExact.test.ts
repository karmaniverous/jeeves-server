/**
 * A download link opens exactly its file (Decision 43; T30, #351 finding 1).
 * Before T30 the link was a path share key, which jeeves lower-cases and
 * accepts for every path beneath the one signed. So a link handed out for a
 * file named as another folder in another case opened everything in that
 * folder, here the one that holds the server's config, to whoever held it.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;

beforeAll(async () => {
  mcp = await startMcpWire();
});

afterAll(async () => {
  await mcp.wire.close();
});

const ADMIN_MCP = { authorization: `Bearer ${MCP_KEYS.admin}` };

/** True when this file system tells `a` from `A` (Linux, usually). */
function caseSensitive(): boolean {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'case-'));
  fs.writeFileSync(path.join(dir, 'a'), '');
  const sensitive = !fs.existsSync(path.join(dir, 'A'));
  fs.rmSync(dir, { recursive: true });
  return sensitive;
}

/** Swap the case of a browse path's last segment. */
const caseVariant = (url: string) => {
  const i = url.lastIndexOf('/') + 1;
  return url.slice(0, i) + url.slice(i).toUpperCase();
};

describe("a download link from an unscoped insider's MCP key", () => {
  // A case variant of an existing folder can only be created where the file
  // system tells them apart; elsewhere it is the folder itself (a 409).
  it.skipIf(!caseSensitive())(
    'opens its case-variant file and refuses the config beneath the original folder',
    {
      meta: {
        harm: 'access',
        catches:
          'A download link opens a file whose name differs only in its case, such as the config.',
      },
    },
    async () => {
      const variant = caseVariant(mcp.configDirUrl);
      expect(variant).not.toBe(mcp.configDirUrl);
      const created = await mcp.wire.app.inject({
        method: 'POST',
        url: `/api/create-file${variant}`,
        headers: ADMIN_MCP,
        payload: { content: 'decoy' },
      });
      expect(created.statusCode).toBe(200);
      const minted = await mcp.wire.app.inject({
        method: 'GET',
        url: `/api/download-link${variant}`,
        headers: ADMIN_MCP,
      });
      expect(minted.statusCode).toBe(200);
      const link = new URL(minted.json<{ url: string }>().url);

      const own = await mcp.wire.app.inject({
        method: 'GET',
        url: link.pathname + link.search,
      });
      expect([own.statusCode, own.body]).toEqual([200, 'decoy']);

      const config = await mcp.wire.app.inject({
        method: 'GET',
        url: `/api/raw${mcp.configUrl}${link.search}`,
      });
      expect([401, 403]).toContain(config.statusCode);
      expect(config.body).not.toContain(WIRE_SESSION_SECRET);
    },
  );

  // A `|` in a name is legal off Windows.
  it.skipIf(process.platform === 'win32')(
    'refuses a link whose expiry was forged from a name holding `|` (review of finding 1)',
    {
      meta: {
        harm: 'access',
        catches:
          "A file's name can be made up so that its link opens for longer than allowed.",
      },
    },
    async () => {
      const later = '9999999999999';
      const decoy = `${mcp.configUrl}|${later}`.replace(/\|/g, '%7C');
      const created = await mcp.wire.app.inject({
        method: 'POST',
        url: `/api/create-file${decoy}`,
        headers: ADMIN_MCP,
        payload: { content: 'decoy' },
      });
      expect(created.statusCode).toBe(200);
      const minted = await mcp.wire.app.inject({
        method: 'GET',
        url: `/api/download-link${decoy}`,
        headers: ADMIN_MCP,
      });
      const link = new URL(minted.json<{ url: string }>().url);
      const k = String(link.searchParams.get('k'));
      const exp = String(link.searchParams.get('exp'));
      const forged = await mcp.wire.app.inject({
        method: 'GET',
        url: `/api/raw${mcp.configUrl}?k=${k}&exp=${later}%7C${exp}&download=1`,
      });
      expect([401, 403]).toContain(forged.statusCode);
      expect(forged.body).not.toContain(WIRE_SESSION_SECRET);
    },
  );
});
