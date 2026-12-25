/**
 * `fileContent`'s reading fields through the real access hook (Decisions 49, 63, 75): `binary=refuse` answers 415 for a file that isn't text, naming `fileImage` for an image and `downloadLink` otherwise; `maxBytes` answers 413 for a larger text file, naming `downloadLink`; `links=1` lists where a Markdown document's links lead, only to paths the caller may read (its scopes), never for a share credential, and never changes `content`. Without the fields the reply is as before.
 */

import fs from 'node:fs';
import path from 'node:path';

import { computePathKey } from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { getConfig } from './config/index.js';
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
import { encodeUrlPath, getRoots, urlPathToFs } from './util/platform.js';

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

/** One link row. */
interface Link {
  href: string;
  path: string;
  url?: string;
}

/** The reply's fields these tests read. */
interface Reply {
  code?: string;
  message?: string;
  type?: string;
  content?: string;
  links?: Link[];
}

/** Write a file under the content root. */
const put = (rel: string, text: string) => {
  const file = path.join(mcp.wire.contentDir, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

/** GET `fileContent` with a query: status and JSON body. */
async function read(
  rel: string,
  query: string,
  headers: Record<string, string> = ADMIN_MCP,
) {
  const res = await mcp.wire.app.inject({
    method: 'GET',
    url: `/api/file${root}/${rel}?${query}`,
    headers,
  });
  return { status: res.statusCode, body: res.json<Reply>() };
}

describe('binary=refuse', () => {
  it.each([
    ['data.bin', 'downloadLink'],
    ['image.png', 'fileImage'],
  ])('refuses %s with 415 naming %s', async (rel, tool) => {
    const { status, body } = await read(rel, 'raw=1&binary=refuse');
    expect([status, body.code]).toEqual([415, 'SERVER_UNSUPPORTED_MEDIA']);
    expect(body.message).toContain(tool);
  });

  it('takes a file of a text type as text, whatever its bytes', async () => {
    put('nul.md', '# A\u0000B\n');
    expect((await read('nul.md', 'raw=1&binary=refuse')).body.type).toBe(
      'markdown',
    );
  });

  it('returns text as before, and binaries as before without it', async () => {
    expect((await read('doc.md', 'raw=1&binary=refuse')).body.type).toBe(
      'markdown',
    );
    expect((await read('data.bin', 'raw=1')).body.type).toBe('binary');
  });
});

describe('maxBytes', () => {
  const size = () =>
    fs.statSync(path.join(mcp.wire.contentDir, 'large.txt')).size;

  it('returns a text file of exactly maxBytes and refuses a larger one (413)', async () => {
    expect(
      (await read('large.txt', `raw=1&maxBytes=${String(size())}`)).status,
    ).toBe(200);
    const { status, body } = await read(
      'large.txt',
      `raw=1&maxBytes=${String(size() - 1)}`,
    );
    expect([status, body.code]).toEqual([413, 'SERVER_TOO_LARGE']);
    expect(body.message).toContain('downloadLink');
  });

  it('holds rendered and diagram replies to it too', async () => {
    expect((await read('doc.md', 'maxBytes=10')).status).toBe(413);
    expect((await read('flow.mmd', 'raw=1&maxBytes=5')).status).toBe(413);
  });

  it('leaves a binary to binary=refuse', async () => {
    expect((await read('data.bin', 'raw=1&maxBytes=1')).body.type).toBe(
      'binary',
    );
  });

  it.each(['0', '-1', 'x'])('refuses maxBytes=%s (400)', async (maxBytes) => {
    const { status, body } = await read('doc.md', `raw=1&maxBytes=${maxBytes}`);
    expect([status, body.code]).toEqual([400, 'FST_ERR_VALIDATION']);
  });
});

describe('links=1', () => {
  it("lists doc.md's links with browse paths and page URLs, content untouched", async () => {
    const { body } = await read('doc.md', 'raw=1&links=1');
    expect(body.links).toEqual([
      {
        href: 'sub%20dir/inner.md',
        path: `${root}/sub dir/inner.md`,
        url: `https://wire.test/browse${root}/sub%20dir/inner.md`,
      },
      {
        href: 'image.png',
        path: `${root}/image.png`,
        url: `https://wire.test/browse${root}/image.png`,
      },
    ]);
    expect(body.content).toBe(
      fs.readFileSync(path.join(mcp.wire.contentDir, 'doc.md'), 'utf8'),
    );
  });

  it('leaves out anchors, external links, missing paths and paths above the roots', async () => {
    put(
      'links.md',
      '[a](#top) [b](https://example.com/x) [c](missing.md) [d](../../../../etc/passwd) [e](/browse/nowhere/x.md) <a href="sub%20dir/inner.md">f</a>\n',
    );
    const { body } = await read('links.md', 'raw=1&links=1');
    expect(body.links?.map((l) => l.href)).toEqual(['sub%20dir/inner.md']);
  });

  it('leaves out what an insider is denied, and nothing for an unscoped one', async () => {
    put('both.md', '[s](private/secret.md) [d](doc.md)\n');
    const hrefs = async (headers: Record<string, string>) =>
      (await read('both.md', 'raw=1&links=1', headers)).body.links?.map(
        (l) => l.href,
      );
    const denied = { authorization: `Bearer ${MCP_KEYS.denied}` };
    const all = ['private/secret.md', 'doc.md'];
    expect(await hrefs(denied)).toEqual(['doc.md']);
    expect(await hrefs(ADMIN_MCP)).toEqual(all);
    expect(await hrefs(adminSession())).toEqual(all);
  });

  it("leaves out what a scoped caller's scopes don't grant", async () => {
    put('public/index.md', '[up](../doc.md) [leaf](deeper/leaf.md)\n');
    const { body } = await read('public/index.md', 'raw=1&links=1', SCOPED_MCP);
    expect(body.links?.map((l) => l.path)).toEqual([
      `${root}/public/deeper/leaf.md`,
    ]);
  });

  it('lists a filesystem path written in the text, as the web view links it (#293)', async () => {
    const target = path.join(mcp.wire.contentDir, 'doc.md');
    put('paths.md', `See ${target} for more.\n`);
    const { body } = await read('paths.md', 'raw=1&links=1');
    expect(body.links).toHaveLength(1);
    const [link] = body.links ?? [];
    expect(link.href).toBe(target);
    const roots = getRoots(getConfig().roots);
    expect(urlPathToFs(link.path, roots)).toBe(target);
    expect(link.url).toBe(
      `https://wire.test/browse${encodeUrlPath(link.path)}`,
    );
  });

  it('leaves out page URLs when no public origin is known', async () => {
    dropPublicOrigin();
    const { body } = await read('doc.md', 'raw=1&links=1');
    expect(body.links?.[0]).toEqual({
      href: 'sub%20dir/inner.md',
      path: `${root}/sub dir/inner.md`,
    });
  });

  it('lists nothing for a share credential', async () => {
    const k = computePathKey(WIRE_SEEDS.admin, `${root}/doc.md`);
    expect(
      (await read('doc.md', `raw=1&links=1&k=${k}`, {})).body.links,
    ).toEqual([]);
  });

  it('is left out without links=1, and for a file that is not Markdown', async () => {
    expect((await read('doc.md', 'raw=1')).body).not.toHaveProperty('links');
    expect((await read('data.csv', 'raw=1&links=1')).body).not.toHaveProperty(
      'links',
    );
  });

  it('is listed on the rendered reply too', async () => {
    const { body } = await read('doc.md', 'links=1');
    expect(body.links).toHaveLength(2);
  });
});
