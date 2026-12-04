// @vitest-environment node
/**
 * An empty segment right after the root (`d//tmp/…`) is handled as every
 * other empty segment (T30b, #351 finding 34): collapsed on the reading
 * entries, as `d/tmp/docs//readme.md` always was, and 400
 * `SERVER_INVALID_PATH` on the file and folder operations, never 403. Before
 * T30b a scoped caller's `d//tmp/…` failed the scope check (403
 * `SERVER_OUT_OF_SCOPE`), which reads as a broken fence. `""` and `/` still
 * name the root, which a scoped caller may not read (403). Through `/mcp`
 * and REST, with a scoped insider's MCP key and session.
 */

import fs from 'node:fs';
import path from 'node:path';

import { toToolName } from '@karmaniverous/jeeves/catalog';
import { textOf } from '@karmaniverous/jeeves/mcp/testing';
import { MCP_TOOL_PREFIX } from '@karmaniverous/jeeves-server-mcp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import {
  bearer,
  connectMcp,
  type McpTestClient,
  routeErrorOf,
} from './testing/mcpClient.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;
let client: McpTestClient;
/** The root's id: `wireroot`. */
let root: string;

beforeAll(async () => {
  mcp = await startMcpWire();
  root = mcp.wire.rootUrl.replace(/^\/+/, '');
  // A scoped insider's key: an unscoped one's scope matches `//…` too, so
  // only a scoped caller met the 403.
  client = await connectMcp(mcp.wire.app, MCP_KEYS.scoped);
});

beforeEach(() => {
  mcp.wire.reset();
  mcp.apply();
  fs.copyFileSync(
    path.join(mcp.wire.contentDir, 'image.png'),
    path.join(mcp.wire.contentDir, 'public', 'image.png'),
  );
});

afterAll(async () => {
  await client.close();
  await mcp.wire.close();
});

/** A browse path under the root, its first segment after an empty one. */
const doubled = (rel: string) => `${root}//${rel}`;
/** The same path, spelt plainly. */
const plain = (rel: string) => `${root}/${rel}`;

/** Call a tool by entry name. */
const call = (entry: string, args: Record<string, unknown>) =>
  client.callTool({
    name: toToolName(MCP_TOOL_PREFIX, entry),
    arguments: args,
  });

const INVALID_PATH = { statusCode: 400, code: 'SERVER_INVALID_PATH' };
const OUT_OF_SCOPE = { statusCode: 403, code: 'SERVER_OUT_OF_SCOPE' };

describe('an empty segment after the root, through /mcp', () => {
  it.each([
    ['fileContent', 'public/shared.md'],
    ['linkInfo', 'public/shared.md'],
    ['browse', 'public'],
  ])('%s answers root//path exactly as root/path', async (entry, rel) => {
    const once = await call(entry, { path: plain(rel) });
    const twice = await call(entry, { path: doubled(rel) });
    expect(routeErrorOf(once)).toBeUndefined();
    expect(textOf(twice)).toBe(textOf(once));
  });

  it.each([
    ['fileImage', 'public/image.png'],
    ['downloadLink', 'public/shared.md'],
  ])('%s takes root//path', async (entry, rel) => {
    expect(routeErrorOf(await call(entry, { path: doubled(rel) }))).toBe(
      undefined,
    );
  });

  it('fileWrite takes root//path and answers the plain browse path', async () => {
    const { sha256 } = JSON.parse(
      textOf(await call('fileContent', { path: doubled('public/shared.md') })),
    ) as { sha256: string };
    const write = await call('fileWrite', {
      path: doubled('public/shared.md'),
      content: 'changed',
      expectedSha256: sha256,
    });
    expect(routeErrorOf(write)).toBeUndefined();
    expect(JSON.parse(textOf(write))).toMatchObject({
      path: `/${plain('public/shared.md')}`,
    });
  });

  it('renderDiagram reads root//path as root/path (a missing file: 404)', async () => {
    for (const spelled of [plain, doubled])
      expect(
        routeErrorOf(
          await call('renderDiagram', {
            type: 'plantuml',
            path: spelled('public/missing.puml'),
          }),
        ),
      ).toMatchObject({ statusCode: 404, code: 'SERVER_NOT_FOUND' });
  });

  it.each([
    ['fileCreate', { path: doubled('public/new.md') }],
    ['directoryCreate', { path: doubled('public/newdir') }],
    ['pathDelete', { path: doubled('public/shared.md'), userConfirmed: true }],
    [
      'pathCopy',
      { path: doubled('public/shared.md'), destination: plain('public') },
    ],
    [
      'pathMove',
      {
        path: doubled('public/shared.md'),
        destination: plain('public'),
        name: 'moved.md',
        userConfirmed: true,
      },
    ],
    [
      'pathRename',
      {
        path: doubled('public/shared.md'),
        name: 'renamed.md',
        userConfirmed: true,
      },
    ],
  ])('%s answers root//path with 400, never 403', async (entry, args) => {
    expect(routeErrorOf(await call(entry, args))).toMatchObject(INVALID_PATH);
    expect(
      fs.existsSync(path.join(mcp.wire.contentDir, 'public', 'shared.md')),
    ).toBe(true);
  });

  it("keeps root//path behind the fence and the caller's scopes (403)", async () => {
    // The scoped key's own scopes leave out private/.
    expect(
      routeErrorOf(
        await call('fileContent', { path: doubled('private/x.md') }),
      ),
    ).toMatchObject(OUT_OF_SCOPE);
    // An unscoped insider's key: only the fence (mcp.scopes) denies it.
    for (const url of [
      `/api/file/${doubled('private/x.md')}`,
      `/api/path/${doubled('private')}`,
      `/api/file//${root}//private//x.md`,
    ]) {
      const res = await mcp.wire.app.inject({
        url,
        headers: bearer(MCP_KEYS.admin),
      });
      expect({
        url,
        status: res.statusCode,
        body: res.json<object>(),
      }).toMatchObject({
        url,
        status: 403,
        body: { code: 'SERVER_OUT_OF_SCOPE' },
      });
    }
  });

  it('still reads "" and "/" as the root, outside a scoped key (403)', async () => {
    for (const spelled of ['', '/'])
      expect(
        routeErrorOf(await call('fileContent', { path: spelled })),
      ).toMatchObject(OUT_OF_SCOPE);
  });
});

describe('an empty segment after the root, over REST', () => {
  const SESSION = {
    cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS.scoped, WIRE_SESSION_SECRET)}`,
  };
  const callers = [
    ['an MCP key', bearer(MCP_KEYS.scoped)],
    ['a session', SESSION],
  ] as const;

  /** Send a request; status and JSON body. */
  async function send(
    method: 'GET' | 'POST' | 'PUT',
    url: string,
    headers: Record<string, string>,
    payload?: object | Buffer,
  ) {
    const res = await mcp.wire.app.inject({
      method,
      url,
      headers: {
        ...headers,
        ...(Buffer.isBuffer(payload)
          ? { 'content-type': 'application/octet-stream' }
          : payload
            ? { 'content-type': 'application/json' }
            : {}),
      },
      ...(payload ? { payload } : {}),
    });
    return { statusCode: res.statusCode, body: res.body };
  }

  it.each(callers)(
    'reading entries read root//path as root/path (%s)',
    async (_caller, headers) => {
      for (const [prefix, rel] of [
        ['/api/file/', 'public/shared.md'],
        ['/api/path/', 'public'],
        ['/api/raw/', 'public/shared.md'],
        ['/api/image/', 'public/image.png'],
      ] as const) {
        const once = await send('GET', prefix + plain(rel), headers);
        const twice = await send('GET', prefix + doubled(rel), headers);
        expect(once.statusCode).toBe(200);
        expect(twice).toEqual(once);
      }
    },
  );

  it.each(callers)(
    'the operation routes answer root//path with 400 (%s)',
    async (_caller, headers) => {
      for (const [method, prefix, payload] of [
        ['POST', '/api/create-file/', {}],
        ['POST', '/api/create-directory/', undefined],
        ['POST', '/api/delete/', { userConfirmed: true }],
        ['POST', '/api/copy/', { destination: plain('public') }],
        [
          'POST',
          '/api/move/',
          { destination: plain('public'), name: 'm.md', userConfirmed: true },
        ],
        ['POST', '/api/rename/', { name: 'r.md', userConfirmed: true }],
        ['PUT', '/api/upload/', Buffer.from('x')],
      ] as const) {
        const target =
          prefix.includes('create') || prefix.includes('upload')
            ? 'public/new.md'
            : 'public/shared.md';
        const res = await send(
          method,
          prefix + doubled(target),
          headers,
          payload,
        );
        expect({ url: prefix, ...res }).toMatchObject({
          url: prefix,
          statusCode: 400,
          body: expect.stringContaining('SERVER_INVALID_PATH') as string,
        });
      }
      expect(
        fs.existsSync(path.join(mcp.wire.contentDir, 'public', 'shared.md')),
      ).toBe(true);
      expect(
        fs.existsSync(path.join(mcp.wire.contentDir, 'public', 'new.md')),
      ).toBe(false);
    },
  );
});
