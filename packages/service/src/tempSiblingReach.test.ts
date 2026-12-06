/**
 * Temporary siblings are unreachable (Decision 118), through the real app: a path named `.<name>.jeeves-tmp-<hex>`, or inside a folder so named, answers 404 on every catalog route that takes a path, for a session, a machine key and an MCP key, under any case and through a link; such a name is refused (400) for a new entry; listings, counts, archives, link lists and copies leave such entries out; a folder delete removes them; a parked `keep-` entry stays reachable.
 */

import fs from 'node:fs';
import path from 'node:path';

import {
  computeInsiderKey,
  SERVER_CATALOG,
} from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { routeAccess } from './api/routeAccess.js';
import { createSessionCookie } from './auth/session.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from './test/wire/wireFixture.js';
import {
  jsonBody,
  MCP_KEYS,
  type McpWire,
  startMcpWire,
} from './testing/mcpWire.js';

const TEMP = '.note.md.jeeves-tmp-0a1b2c';
const PARKED = '.note.md.jeeves-tmp-keep-0a1b2c';
const TEMP_DIR = '.copy.jeeves-tmp-ffee00';

let mcp: McpWire;
let folder: string;

beforeAll(async () => {
  mcp = await startMcpWire();
});

afterAll(async () => {
  await mcp.wire.close();
});

beforeEach(() => {
  folder = path.join(mcp.wire.contentDir, 'reach');
  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(path.join(folder, 'box', TEMP_DIR), { recursive: true });
  fs.mkdirSync(path.join(folder, 'dest'));
  fs.writeFileSync(path.join(folder, 'note.md'), `# Note\n\n[t](${TEMP})\n`);
  fs.writeFileSync(path.join(folder, TEMP), '# Secret draft\n');
  fs.writeFileSync(path.join(folder, PARKED), '# Parked\n');
  fs.writeFileSync(path.join(folder, 'box', 'a.md'), 'a');
  fs.writeFileSync(path.join(folder, 'box', TEMP), 'draft');
  fs.writeFileSync(path.join(folder, 'box', TEMP_DIR, 'inner.md'), 'inner');
});

/** Browse path (no leading slash) of a path under the test folder. */
const at = (rel: string): string =>
  `${mcp.wire.rootUrl.slice(1)}/reach/${rel}`.replace(/\/$/, '');

const SESSION = () => ({
  cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`,
});
const MACHINE = { 'x-test-key': computeInsiderKey(WIRE_SEEDS.primary) };
const BEARER = { authorization: `Bearer ${MCP_KEYS.admin}` };

interface Reply {
  status: number;
  code: string | undefined;
  body: Record<string, unknown>;
  raw: Buffer;
}

/**
 * Send a request as a caller. The machine key travels as `k`.
 */
async function send(
  method: 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT',
  url: string,
  headers: Record<string, string> = SESSION(),
  payload?: object | Buffer,
): Promise<Reply> {
  const { 'x-test-key': key, ...rest } = headers;
  const res = await mcp.wire.app.inject({
    method,
    url: key ? `${url}${url.includes('?') ? '&' : '?'}k=${key}` : url,
    headers: {
      ...rest,
      ...(Buffer.isBuffer(payload)
        ? { 'content-type': 'application/octet-stream' }
        : {}),
    },
    ...(payload === undefined ? {} : { payload }),
  });
  const body = jsonBody<Record<string, unknown>>(res);
  return {
    status: res.statusCode,
    code: typeof body['code'] === 'string' ? body['code'] : undefined,
    body,
    raw: res.rawPayload,
  };
}

const NOT_FOUND = [404, 'SERVER_NOT_FOUND'];
const RESERVED = [400, 'SERVER_INVALID_REQUEST'];
const outcome = (reply: Reply) => [reply.status, reply.code];

/** Every catalog entry that takes a browse path as `*`. */
const WILDCARD = SERVER_CATALOG.entries.filter((e) => e.path.endsWith('/*'));

/** The entries that make what their `*` names. */
const CREATORS = new Set(['fileCreate', 'fileUpload', 'directoryCreate']);

/** A body each entry's schema accepts, so the request reaches its handler. */
const BODIES: Record<string, object | Buffer> = {
  fileWrite: { content: 'x' },
  fileEdit: {
    edits: [{ oldText: 'a', newText: 'b' }],
    expectedSha256: 'ab'.repeat(32),
  },
  fileMutate: { action: 'toggle-checkbox', index: 0, checked: true },
  fileCreate: { content: 'x' },
  fileUpload: Buffer.from('x'),
  pathDelete: { userConfirmed: true },
  pathCopy: { destination: '/x' },
  pathMove: { destination: '/x', userConfirmed: true },
  pathRename: { name: 'other.md', userConfirmed: true },
};

const urlOf = (entry: { path: string }, rel: string) =>
  entry.path.replace('*', at(rel));

describe('a temporary sibling as the target of a request', () => {
  it('covers every route family that takes a path', () => {
    expect(WILDCARD.map((e) => e.name).sort()).toEqual(
      [
        'browse',
        'directoryCreate',
        'downloadLink',
        'export',
        'exportCacheClear',
        'exportMermaid',
        'exportPlantUml',
        'fileContent',
        'fileCreate',
        'fileEdit',
        'fileImage',
        'fileMutate',
        'fileUpload',
        'fileWrite',
        'linkInfo',
        'pathCopy',
        'pathDelete',
        'pathMove',
        'pathRename',
        'raw',
      ].sort(),
    );
  });

  it.each(WILDCARD.filter((e) => !CREATORS.has(e.name)))(
    '$name answers 404 for it, and for a path inside one',
    async (entry) => {
      for (const rel of [TEMP, `box/${TEMP_DIR}`, `box/${TEMP_DIR}/inner.md`]) {
        const reply = await send(
          entry.method,
          urlOf(entry, rel),
          SESSION(),
          BODIES[entry.name],
        );
        expect([rel, ...outcome(reply)]).toEqual([rel, ...NOT_FOUND]);
      }
      expect(fs.readFileSync(path.join(folder, TEMP), 'utf8')).toBe(
        '# Secret draft\n',
      );
      expect(
        fs.existsSync(path.join(folder, 'box', TEMP_DIR, 'inner.md')),
      ).toBe(true);
    },
  );

  it.each(WILDCARD.filter((e) => !CREATORS.has(e.name)))(
    '$name answers a machine key and an MCP key alike',
    async (entry) => {
      const machine = await send(
        entry.method,
        urlOf(entry, TEMP),
        MACHINE,
        BODIES[entry.name],
      );
      expect(outcome(machine)).toEqual(NOT_FOUND);
      const bearer = await send(
        entry.method,
        urlOf(entry, TEMP),
        BEARER,
        BODIES[entry.name],
      );
      expect(outcome(bearer)).toEqual(
        routeAccess(entry.name).mcpKey ? NOT_FOUND : [403, 'SERVER_FORBIDDEN'],
      );
    },
  );

  it('answers 404 under another case, and with the tail Windows drops', async () => {
    for (const name of [TEMP.toUpperCase(), `${TEMP}.`, `${TEMP}::$DATA`]) {
      const reply = await send(
        'GET',
        `/api/file/${at(encodeURIComponent(name))}`,
      );
      expect([name, ...outcome(reply)]).toEqual([name, ...NOT_FOUND]);
    }
  });

  // A file link needs Developer Mode or a privilege on Windows; the
  // spelt-path cases above run there.
  it.skipIf(process.platform === 'win32')(
    'answers 404 through a link to one',
    async () => {
      fs.symlinkSync(path.join(folder, TEMP), path.join(folder, 'link.md'));
      fs.symlinkSync(
        path.join(folder, 'box', TEMP_DIR),
        path.join(folder, 'linked'),
      );
      expect(outcome(await send('GET', `/api/file/${at('link.md')}`))).toEqual(
        NOT_FOUND,
      );
      expect(
        outcome(await send('GET', `/api/raw/${at('linked/inner.md')}`)),
      ).toEqual(NOT_FOUND);
    },
  );

  it('keeps a parked entry reachable', async () => {
    const read = await send('GET', `/api/file/${at(PARKED)}`);
    expect([read.status, read.body['content']]).toEqual([200, '# Parked\n']);
    const renamed = await send('POST', `/api/rename/${at(PARKED)}`, SESSION(), {
      name: 'note2.md',
      userConfirmed: true,
    });
    expect(renamed.status).toBe(200);
    expect(fs.existsSync(path.join(folder, 'note2.md'))).toBe(true);
  });

  it('refuses it to the routes that name a path in the body or query', async () => {
    const share = await send('POST', '/api/share', SESSION(), {
      path: `/${at(TEMP)}`,
    });
    expect(outcome(share)).toEqual(NOT_FOUND);
    const shareFor = await send('POST', '/api/share-for', SESSION(), {
      path: `/${at(TEMP)}`,
      insiders: [WIRE_EMAILS.admin],
    });
    expect(outcome(shareFor)).toEqual(NOT_FOUND);
    const resolved = await send(
      'GET',
      `/api/resolve-path?fsPath=${encodeURIComponent(path.join(folder, TEMP))}`,
    );
    expect(outcome(resolved)).toEqual(NOT_FOUND);
    const diagram = await send('POST', '/api/render-diagram', SESSION(), {
      type: 'mermaid',
      path: at(TEMP),
    });
    expect(outcome(diagram)).toEqual(NOT_FOUND);
    // The same calls on the file beside it pass these checks.
    const ok = await send('POST', '/api/share', SESSION(), {
      path: `/${at('note.md')}`,
    });
    expect(ok.status).toBe(200);
  });
});

describe('a temporary sibling as the name of a new entry', () => {
  it.each([
    ['fileCreate', 'POST', 'create-file', { content: 'x' }],
    ['fileUpload', 'PUT', 'upload', Buffer.from('x')],
    ['directoryCreate', 'POST', 'create-directory', undefined],
  ] as const)(
    '%s answers 400 and makes nothing',
    async (_name, method, route, payload) => {
      const name = '.new.md.jeeves-tmp-abc123';
      for (const caller of [SESSION(), MACHINE, BEARER]) {
        const reply = await send(
          method,
          `/api/${route}/${at(name)}`,
          caller,
          payload,
        );
        expect(outcome(reply)).toEqual(RESERVED);
      }
      expect(fs.existsSync(path.join(folder, name))).toBe(false);
      // A parked name is no temporary sibling's.
      const parked = await send(
        method,
        `/api/${route}/${at('.new.md.jeeves-tmp-keep-abc123')}`,
        SESSION(),
        payload,
      );
      expect(parked.status).toBe(200);
    },
  );

  it.each([
    ['pathCopy', 'copy'],
    ['pathMove', 'move'],
  ])('%s answers 400 for it as the new name', async (_name, route) => {
    const reply = await send('POST', `/api/${route}/${at('note.md')}`, BEARER, {
      destination: `/${at('dest')}`,
      name: TEMP,
      userConfirmed: true,
    });
    expect(outcome(reply)).toEqual(RESERVED);
    expect(fs.readdirSync(path.join(folder, 'dest'))).toEqual([]);
    expect(fs.existsSync(path.join(folder, 'note.md'))).toBe(true);
  });

  it('pathRename answers 400 for it, in any case', async () => {
    for (const name of [TEMP, '.X.JEEVES-TMP-AB12']) {
      const reply = await send(
        'POST',
        `/api/rename/${at('box/a.md')}`,
        SESSION(),
        { name, userConfirmed: true },
      );
      expect(outcome(reply)).toEqual(RESERVED);
    }
    expect(fs.existsSync(path.join(folder, 'box', 'a.md'))).toBe(true);
  });

  it('answers 404 for a destination folder that is one', async () => {
    const reply = await send('POST', `/api/copy/${at('note.md')}`, SESSION(), {
      destination: `/${at(`box/${TEMP_DIR}`)}`,
    });
    expect(outcome(reply)).toEqual(NOT_FOUND);
    expect(fs.readdirSync(path.join(folder, 'box', TEMP_DIR))).toEqual([
      'inner.md',
    ]);
  });
});

describe('temporary siblings in listings and what is built on them', () => {
  const names = (reply: Reply) =>
    (reply.body['entries'] as { name: string; itemCount: number | null }[]).map(
      (e) => e.name,
    );

  it.each([
    ['a session', SESSION],
    ['a machine key', () => MACHINE],
    ['an MCP key', () => BEARER],
  ])('leaves them out of a listing for %s', async (_who, caller) => {
    const plain = await send('GET', `/api/path/${at('')}`, caller());
    expect(names(plain)).toEqual(['box', 'dest', PARKED, 'note.md']);
    const batch = await send(
      'GET',
      `/api/path/${at('box')}?sort=size&limit=10`,
      caller(),
    );
    expect([names(batch), batch.body['total']]).toEqual([['a.md'], 1]);
  });

  it('leaves them out of a folder count, with scopes and without', async () => {
    const counts = async (headers: Record<string, string>) => {
      const reply = await send('GET', `/api/path/${at('')}`, headers);
      const entries = reply.body['entries'] as {
        name: string;
        itemCount: number | null;
      }[];
      return entries.find((e) => e.name === 'box')?.itemCount;
    };
    expect(await counts(SESSION())).toBe(1);
    // An MCP key is scoped by the fence, so its count takes the other path.
    expect(await counts(BEARER)).toBe(1);
  });

  it('leaves them out of a Markdown link list', async () => {
    fs.writeFileSync(
      path.join(folder, 'links.md'),
      `[t](${TEMP}) [p](${PARKED}) [n](note.md)\n`,
    );
    const reply = await send('GET', `/api/file/${at('links.md')}?links=1`);
    const links = reply.body['links'] as { href: string }[];
    expect(links.map((l) => l.href)).toEqual([PARKED, 'note.md']);
  });

  it('leaves them out of an archive', async () => {
    const reply = await send('GET', `/api/export/${at('box')}?format=tar`);
    expect(reply.status).toBe(200);
    const tar = reply.raw.toString('latin1');
    expect(tar.includes('box/a.md')).toBe(true);
    expect(tar.includes('jeeves-tmp')).toBe(false);
    expect(tar.includes('inner.md')).toBe(false);
  });

  it('a folder copy skips them, and counts without them', async () => {
    const preview = await send('POST', `/api/copy/${at('box')}`, SESSION(), {
      destination: `/${at('dest')}`,
      dryRun: true,
    });
    expect([preview.status, preview.body['entries']]).toEqual([200, 2]);
    const reply = await send('POST', `/api/copy/${at('box')}`, SESSION(), {
      destination: `/${at('dest')}`,
    });
    expect([reply.status, reply.body['copied']]).toEqual([200, 2]);
    expect(fs.readdirSync(path.join(folder, 'dest', 'box'))).toEqual(['a.md']);
    // The source keeps them.
    expect(fs.existsSync(path.join(folder, 'box', TEMP))).toBe(true);
  });

  it('a folder move takes them along', async () => {
    const reply = await send('POST', `/api/move/${at('box')}`, SESSION(), {
      destination: `/${at('dest')}`,
      userConfirmed: true,
    });
    expect(reply.status).toBe(200);
    expect(fs.readdirSync(path.join(folder, 'dest', 'box')).sort()).toEqual(
      [TEMP_DIR, TEMP, 'a.md'].sort(),
    );
  });

  it('a folder delete removes them', async () => {
    const reply = await send('POST', `/api/delete/${at('box')}`, SESSION(), {
      userConfirmed: true,
    });
    expect([reply.status, reply.body['deleted']]).toEqual([200, 5]);
    expect(fs.existsSync(path.join(folder, 'box'))).toBe(false);
  });
});
