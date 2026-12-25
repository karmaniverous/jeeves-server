// @vitest-environment node
/**
 * Links minted through a grant, through the real app (spec 3.19 §5.4): a grant's access token mints download and upload links that work like a session's, bound to the grant, so each is refused once the grant is revoked, idle-expired or replaced by a new consent; a download link opens only its file, and an upload link acts as the grant does now, and only a `write` grant mints one.
 */

import fs from 'node:fs';

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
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

/** Mint an upload link with a grant's token. */
async function uploadLink(token: string, file = 'public/new.md') {
  const res = await mcp.wire.app.inject({
    method: 'POST',
    url: `/api/upload-link${root}/${file}`,
    headers: bearer(token),
    payload: { mode: 'create' },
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
  it('downloads its file, and only that file', async () => {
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
  });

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
  ])('is refused once its grant is %s', async (_name, end) => {
    const { grant, tokens } = await grantFor(as, 'read');
    const link = await downloadLink(tokens.accessToken);
    expect((await use(link)).statusCode).toBe(200);
    await end(grant.id);
    expect((await use(link)).statusCode).toBe(401);
  });

  it('is refused once its file is outside what the grant may read', async () => {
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
  });

  it('is refused while the authorization server is off', async () => {
    const { tokens } = await grantFor(as, 'read');
    const link = await downloadLink(tokens.accessToken);
    disableAuthorizationServer(mcp);
    expect((await use(link)).statusCode).toBe(401);
  });
});

describe('an upload link minted through a grant', () => {
  it('uploads as the grant while it counts', async () => {
    const { tokens } = await grantFor(as, 'write');
    const link = await uploadLink(tokens.accessToken);
    expect(link).toMatch(/^\/api\/upload\/.*new\.md\?k=[0-9a-f]{32}&exp=\d+$/);
    const res = await use(link, 'PUT');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ created: `${root}/public/new.md` });
  });

  it('is refused once its grant is revoked', async () => {
    const { grant, tokens } = await grantFor(as, 'write');
    const link = await uploadLink(tokens.accessToken);
    await revokeGrant(as, grant.id, 'insider', 'admin@wire.test');
    expect((await use(link, 'PUT')).statusCode).toBe(401);
  });

  it('is not minted for a read grant (uploadLink needs write)', async () => {
    const { tokens } = await grantFor(as, 'read');
    const res = await mcp.wire.app.inject({
      method: 'POST',
      url: `/api/upload-link${root}/public/new.md`,
      headers: bearer(tokens.accessToken),
      payload: { mode: 'create' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'SERVER_FORBIDDEN' });
  });
});
