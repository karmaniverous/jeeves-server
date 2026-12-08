/**
 * Temporary siblings are unreachable (Decision 118), through the real app: a path named `.<name>.jeeves-tmp-<hex>`, or inside a folder so named, answers 404 on every catalog route that takes a path, for a session, a machine key and an MCP key, under any case and through a link, and on the routes that name a path in the body or query; a parked `keep-` entry stays reachable.
 */

import fs from 'node:fs';
import path from 'node:path';

import { SERVER_CATALOG } from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import { routeAccess } from './api/routeAccess.js';
import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import {
  at,
  NOT_FOUND,
  outcome,
  PARKED,
  reach,
  send,
  TEMP,
  TEMP_DIR,
  useReachFixture,
} from './testing/tempSiblingWire.js';
import {
  ADMIN_BEARER,
  adminSession,
  MACHINE_KEY,
} from './testing/wireCalls.js';

useReachFixture();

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
  // A replace link names an existing file: 404, as any target.
  uploadLink: { mode: 'replace' },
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
        'uploadLink',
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
          adminSession(),
          BODIES[entry.name],
        );
        expect([rel, ...outcome(reply)]).toEqual([rel, ...NOT_FOUND]);
      }
      expect(fs.readFileSync(path.join(reach.folder, TEMP), 'utf8')).toBe(
        '# Secret draft\n',
      );
      expect(
        fs.existsSync(path.join(reach.folder, 'box', TEMP_DIR, 'inner.md')),
      ).toBe(true);
    },
  );

  it.each(WILDCARD.filter((e) => !CREATORS.has(e.name)))(
    '$name answers a machine key and an MCP key alike',
    async (entry) => {
      const machine = await send(
        entry.method,
        urlOf(entry, TEMP),
        MACHINE_KEY,
        BODIES[entry.name],
      );
      expect(outcome(machine)).toEqual(NOT_FOUND);
      const bearer = await send(
        entry.method,
        urlOf(entry, TEMP),
        ADMIN_BEARER,
        BODIES[entry.name],
      );
      expect(outcome(bearer)).toEqual(
        routeAccess(entry.name).resource === 'mcp'
          ? NOT_FOUND
          : [403, 'SERVER_FORBIDDEN'],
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
      fs.symlinkSync(
        path.join(reach.folder, TEMP),
        path.join(reach.folder, 'link.md'),
      );
      fs.symlinkSync(
        path.join(reach.folder, 'box', TEMP_DIR),
        path.join(reach.folder, 'linked'),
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
    const renamed = await send(
      'POST',
      `/api/rename/${at(PARKED)}`,
      adminSession(),
      {
        name: 'note2.md',
        userConfirmed: true,
      },
    );
    expect(renamed.status).toBe(200);
    expect(fs.existsSync(path.join(reach.folder, 'note2.md'))).toBe(true);
  });

  it('refuses it to the routes that name a path in the body or query', async () => {
    const share = await send('POST', '/api/share', adminSession(), {
      path: `/${at(TEMP)}`,
    });
    expect(outcome(share)).toEqual(NOT_FOUND);
    const shareFor = (rel: string) =>
      send('POST', '/api/util/share-for', adminSession(), {
        path: `/${at(rel)}`,
        insiders: [WIRE_EMAILS.admin],
      });
    expect(outcome(await shareFor(TEMP))).toEqual(NOT_FOUND);
    expect((await shareFor('note.md')).status).toBe(200);
    const resolved = await send(
      'GET',
      `/api/resolve-path?fsPath=${encodeURIComponent(path.join(reach.folder, TEMP))}`,
    );
    expect(outcome(resolved)).toEqual(NOT_FOUND);
    const diagram = await send('POST', '/api/render-diagram', adminSession(), {
      type: 'mermaid',
      path: at(TEMP),
    });
    expect(outcome(diagram)).toEqual(NOT_FOUND);
    // The same calls on the file beside it pass these checks.
    const ok = await send('POST', '/api/share', adminSession(), {
      path: `/${at('note.md')}`,
    });
    expect(ok.status).toBe(200);
  });
});
