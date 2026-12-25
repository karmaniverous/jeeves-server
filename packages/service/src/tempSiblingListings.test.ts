/**
 * Temporary siblings in listings and what is built on them (Decision 118), through the real app: `browse` entries, batches and folder counts, a Markdown link list and a folder archive leave them out, for a session, a machine key and an MCP key; a folder copy skips them, a folder move takes them along and a folder delete removes them.
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { MCP_KEYS } from './testing/mcpWire.js';
import {
  at,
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
  type CallHeaders,
  type CallReply,
  MACHINE_KEY,
} from './testing/wireCalls.js';

useReachFixture();

describe('temporary siblings in listings and what is built on them', () => {
  const names = (reply: CallReply) =>
    (reply.body.entries as { name: string; itemCount: number | null }[]).map(
      (e) => e.name,
    );

  it.each([
    ['a session', adminSession],
    ['a machine key', () => MACHINE_KEY],
    ['an MCP key', () => ADMIN_BEARER],
  ])('leaves them out of a listing for %s', async (_who, caller) => {
    const plain = await send('GET', `/api/path/${at('')}`, caller());
    expect(names(plain)).toEqual(['box', 'dest', PARKED, 'note.md']);
    const batch = await send(
      'GET',
      `/api/path/${at('box')}?sort=size&limit=10`,
      caller(),
    );
    expect([names(batch), batch.body.total]).toEqual([['a.md'], 1]);
  });

  it('leaves them out of a folder count, with scopes and without', async () => {
    const counts = async (headers: CallHeaders) => {
      const reply = await send('GET', `/api/path/${at('')}`, headers);
      const entries = reply.body.entries as {
        name: string;
        itemCount: number | null;
      }[];
      return entries.find((e) => e.name === 'box')?.itemCount;
    };
    expect(await counts(adminSession())).toBe(1);
    // An insider with scopes: the count takes the other path.
    expect(await counts({ authorization: `Bearer ${MCP_KEYS.denied}` })).toBe(
      1,
    );
  });

  it('leaves them out of a Markdown link list', async () => {
    fs.writeFileSync(
      path.join(reach.folder, 'links.md'),
      `[t](${TEMP}) [p](${PARKED}) [n](note.md)\n`,
    );
    const reply = await send('GET', `/api/file/${at('links.md')}?links=1`);
    const links = reply.body.links as { href: string }[];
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
    const preview = await send(
      'POST',
      `/api/copy/${at('box')}`,
      adminSession(),
      {
        destination: `/${at('dest')}`,
        dryRun: true,
      },
    );
    expect([preview.status, preview.body.entries]).toEqual([200, 2]);
    const reply = await send('POST', `/api/copy/${at('box')}`, adminSession(), {
      destination: `/${at('dest')}`,
    });
    expect([reply.status, reply.body.copied]).toEqual([200, 2]);
    expect(fs.readdirSync(path.join(reach.folder, 'dest', 'box'))).toEqual([
      'a.md',
    ]);
    // The source keeps them.
    expect(fs.existsSync(path.join(reach.folder, 'box', TEMP))).toBe(true);
  });

  it('a folder move takes them along', async () => {
    const reply = await send('POST', `/api/move/${at('box')}`, adminSession(), {
      destination: `/${at('dest')}`,
      userConfirmed: true,
    });
    // Everything moved and counted: the folder, a.md and the three temporary entries.
    expect([reply.status, reply.body.moved]).toEqual([200, 5]);
    expect(
      fs.readdirSync(path.join(reach.folder, 'dest', 'box')).sort(),
    ).toEqual([TEMP_DIR, TEMP, 'a.md'].sort());
  });

  it('a folder delete removes them', async () => {
    const reply = await send(
      'POST',
      `/api/delete/${at('box')}`,
      adminSession(),
      {
        userConfirmed: true,
      },
    );
    expect([reply.status, reply.body.deleted]).toEqual([200, 5]);
    expect(fs.existsSync(path.join(reach.folder, 'box'))).toBe(false);
  });
});
