import fs from 'node:fs';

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

import { getConfig } from './config/index.js';
import { revokeGrant } from './services/authorizationServer/grants.js';
import type { ActiveAuthorizationServer } from './services/authorizationServer/runtime.js';
import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  enableAuthorizationServer,
  grantFor,
  patchConfig,
} from './testing/grantWire.js';
import { bearer } from './testing/mcpClient.js';
import { type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;
let as: ActiveAuthorizationServer;
let root: string;

beforeAll(async () => {
  mcp = await startMcpWire();
  root = mcp.wire.rootUrl;
});

beforeEach(async () => {
  mcp.wire.reset();
  mcp.apply();
  as = await enableAuthorizationServer(mcp);
});

afterEach(() => {
  disableAuthorizationServer(mcp);
});

afterAll(async () => {
  await mcp.wire.close();
});

/** The path and query of a link a reply names. */
const pathOf = (url: string): string => {
  const parsed = new URL(url);
  return `${parsed.pathname}${parsed.search}`;
};

/** Mint a download link with a grant's token. */
async function downloadLink(token: string, file = 'public/shared.md') {
  const res = await mcp.wire.app.inject({
    url: `/api/download-link${root}/${file}`,
    headers: bearer(token),
  });
  expect(res.statusCode).toBe(200);
  return pathOf(res.json<{ url: string }>().url);
}

/** Use a link with no other credential. */
const use = (link: string, method: 'GET' | 'PUT' = 'GET') =>
  mcp.wire.app.inject({
    method,
    url: link,
    ...(method === 'PUT'
      ? {
          headers: { 'content-type': 'application/octet-stream' },
          payload: Buffer.from('uploaded\n'),
        }
      : {}),
  });

describe('a download link minted through a grant', () => {
  it(
    'downloads its file, and only that file',
    {
      meta: {
        harm: 'access',
        catches: 'A download link made for an app opens other files too.',
      },
    },
    async () => {
      const { grant, tokens } = await grantFor(as, 'read');
      const link = await downloadLink(tokens.accessToken);
      expect(link).toMatch(
        /^\/api\/raw\/.*shared\.md\?k=[0-9a-f]{32}&exp=\d+&download=1$/,
      );
      expect(link).not.toContain(grant.id);
      const res = await use(link);
      expect(res.statusCode).toBe(200);
      expect(res.body).toBe('# Shared\n');
      const other = link.replace('public/shared.md', 'public/deeper/leaf.md');
      expect((await use(other)).statusCode).toBe(401);
    },
  );

  it(
    'ends at its expiry',
    {
      meta: {
        harm: 'access',
        catches: 'A download link made for an app works after it has expired.',
      },
    },
    async () => {
      const { tokens } = await grantFor(as, 'read');
      const link = await downloadLink(tokens.accessToken);
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Number(/exp=(\d+)/.exec(link)?.[1]) + 1000);
      const { statusCode } = await use(link);
      vi.useRealTimers();
      expect(statusCode).toBe(401);
    },
  );

  it.each([
    [
      'revoked',
      async (id: string) => {
        await revokeGrant(as, id, 'insider', 'admin@wire.test');
      },
    ],
    [
      'replaced by a new consent',
      async () => {
        await grantFor(as, 'read');
      },
    ],
    [
      'idle-expired',
      (id: string) =>
        as.store.transact(id, (tx) =>
          tx.save({
            ...tx.grant!,
            lastRefreshedAt: new Date(
              Date.now() - 31 * 86_400_000,
            ).toISOString(),
          }),
        ),
    ],
  ])(
    'is refused once its grant is %s',
    {
      meta: {
        harm: 'access',
        catches:
          'A download link keeps working after its app was disconnected.',
      },
    },
    async (_name, end) => {
      const { grant, tokens } = await grantFor(as, 'read');
      const link = await downloadLink(tokens.accessToken);
      expect((await use(link)).statusCode).toBe(200);
      await end(grant.id);
      expect((await use(link)).statusCode).toBe(401);
    },
  );

  it(
    'is refused once its file is outside what the grant may read',
    {
      meta: {
        harm: 'access',
        catches:
          'A download link opens a file that its maker may no longer read.',
      },
    },
    async () => {
      const { tokens } = await grantFor(as, 'read');
      const link = await downloadLink(tokens.accessToken);
      // The insider's scopes now deny the file.
      const { insiders } = JSON.parse(
        fs.readFileSync(getConfig().configPath, 'utf8'),
      ) as { insiders: Record<string, object> };
      insiders[WIRE_EMAILS.admin] = {
        ...insiders[WIRE_EMAILS.admin],
        deny: [`${root}/public/**`],
      };
      patchConfig({ insiders });
      expect((await use(link)).statusCode).toBe(401);
    },
  );
});
