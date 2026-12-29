import fs from 'node:fs';
import path from 'node:path';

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
import { bearer } from './testing/mcpClient.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';
import { type ConfigFile, patchConfig } from './testing/uploadWire.js';
import { call, type CallHeaders } from './testing/wireCalls.js';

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
  it(
    'is refused for a missing path, outside the scopes and to a share key',
    {
      meta: {
        harm: 'access',
        catches:
          'A link to a PDF or an archive is made for a file that its maker may not see.',
      },
    },
    async () => {
      expect((await ask(ADMIN, 'none.md', 'pdf')).status).toBe(404);
      expect((await ask(SCOPED, 'private', 'zip')).code).toBe(
        'SERVER_OUT_OF_SCOPE',
      );
      expect((await ask({}, 'public', 'zip')).status).toBe(401);
      const k = computePathKey(WIRE_SEEDS.admin, `${root}/public`);
      expect((await ask({ 'x-test-key': k }, 'public', 'zip')).status).toBe(
        403,
      );
    },
  );
});

describe('using a link', () => {
  it(
    'opens for someone signed in who may not open the path',
    {
      meta: {
        harm: 'access',
        catches:
          'Being signed in as somebody else keeps a valid link from being judged by its own terms.',
      },
    },
    async () => {
      const link = await linkFor(ADMIN, 'private');
      expect((await get(link, scopedSession())).status).toBe(200);
      // An MCP key answers for itself (Decision 59).
      expect((await get(link, SCOPED)).status).toBe(403);
      // Nor does it open for them once its maker may not open the path.
      patchConfig((c: ConfigFile) => {
        c.insiders[WIRE_EMAILS.admin].scopes = { deny: [`${root}/private/**`] };
      });
      expect((await get(link, scopedSession())).status).toBe(403);
    },
  );

  it(
    'holds only what its maker may read',
    {
      meta: {
        harm: 'access',
        catches:
          'An archive opened by a link holds files that its maker may not read.',
      },
    },
    async () => {
      const link = await linkFor(bearer(MCP_KEYS.denied), '');
      const zip = (await get(link)).raw.toString('latin1');
      expect(zip).toContain('public/shared.md');
      expect(zip).not.toContain('private/');
    },
  );

  it(
    'opens no other path, format or route',
    {
      meta: {
        harm: 'access',
        catches: 'A link to one export opens other files or formats.',
      },
    },
    async () => {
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
    },
  );

  it(
    "is not opened by a file's download link, by its maker or an app's",
    {
      meta: {
        harm: 'access',
        catches: "A link for one file's download also opens exports.",
      },
    },
    async () => {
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
    },
  );

  it(
    'ends at its expiry',
    {
      meta: {
        harm: 'access',
        catches: 'A link to an export works after it has expired.',
      },
    },
    async () => {
      const link = await linkFor(ADMIN);
      vi.useFakeTimers({
        now: Date.now() + 61 * 60_000,
        toFake: ['Date'],
      });
      expect((await get(link)).status).toBe(401);
    },
  );

  it(
    "ends with its maker's access to the path",
    {
      meta: {
        harm: 'access',
        catches:
          'A link to an export works after its maker lost access to the file.',
      },
    },
    async () => {
      const link = await linkFor(ADMIN);
      patchConfig((c: ConfigFile) => {
        c.insiders[WIRE_EMAILS.admin].scopes = { deny: [`${root}/public/**`] };
      });
      expect((await get(link)).status).toBe(403);
    },
  );
});
