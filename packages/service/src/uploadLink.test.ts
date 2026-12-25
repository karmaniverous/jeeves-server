/**
 * Issuing upload links (#359; Decisions 97, 105, 113, 115), through the real app: `uploadLink` answers a signed URL on the upload route for one path, expiring after `files.uploadLinkTtlMinutes`, and logs `upload_link_issued`; a create link needs a new name in an existing folder (409 for an existing path, 404 without the folder, 400 for a reserved name or with a hash); a replace link names the given hash (409 when already stale) or the file's current one (404 for a missing file); identities only, within their scopes.
 */

import fs from 'node:fs';
import path from 'node:path';

import { computePathKey } from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import { WIRE_SEEDS } from './test/wire/wireFixture.js';
import { dropPublicOrigin, MCP_KEYS } from './testing/mcpWire.js';
import {
  at,
  eventsOf,
  issue,
  OLD_SHA,
  patchConfig,
  up,
  useUploadFixture,
} from './testing/uploadWire.js';
import { ADMIN_BEARER, MACHINE_KEY } from './testing/wireCalls.js';
import { sha256Of } from './util/fileSha256.js';

useUploadFixture();

const MINUTE = 60_000;

describe('uploadLink', () => {
  it('answers a create link on the upload route and logs upload_link_issued', async () => {
    const before = Date.now();
    const reply = await issue('new.bin', { mode: 'create' });
    expect(reply.status).toBe(200);
    expect(Object.keys(reply.body)).toEqual(['url', 'exp', 'mode']);
    const url = new URL(String(reply.body.url));
    expect(url.origin).toBe('https://wire.test');
    expect(url.pathname).toBe(`/api/upload/${at('new.bin')}`);
    expect([...url.searchParams.keys()]).toEqual(['k', 'exp']);
    expect(url.searchParams.get('exp')).toBe(reply.body.exp);
    const exp = Number(reply.body.exp);
    expect(exp).toBeGreaterThanOrEqual(before + 15 * MINUTE);
    expect(exp).toBeLessThanOrEqual(Date.now() + 15 * MINUTE);
    expect(await eventsOf('upload_link_issued')).toEqual([
      expect.objectContaining({
        actor: 'admin@wire.test',
        path: `/${at('new.bin')}`,
        exp: reply.body.exp,
        mode: 'create',
      }),
    ]);
    expect(fs.existsSync(path.join(up.dir, 'new.bin'))).toBe(false);
  });

  it('expires after files.uploadLinkTtlMinutes', async () => {
    patchConfig((c) => {
      c.files = { uploadLinkTtlMinutes: 2 };
    });
    const reply = await issue('new.bin', { mode: 'create' });
    expect(Number(reply.body.exp)).toBeLessThanOrEqual(Date.now() + 2 * MINUTE);
  });

  it('refuses a create link for an existing path (409), a missing folder (404), a reserved name or a hash (400)', async () => {
    const outcomes = [
      await issue('old.bin', { mode: 'create' }),
      await issue('none/new.bin', { mode: 'create' }),
      await issue('.new.bin.jeeves-tmp-0a1b2c', { mode: 'create' }),
      await issue('new.bin', { mode: 'create', expectedSha256: OLD_SHA }),
    ].map((r) => [r.status, r.code]);
    expect(outcomes).toEqual([
      [409, 'SERVER_CONFLICT'],
      [404, 'SERVER_NOT_FOUND'],
      [400, 'SERVER_INVALID_REQUEST'],
      [400, 'SERVER_INVALID_REQUEST'],
    ]);
    expect(await eventsOf('upload_link_issued')).toEqual([]);
  });

  it('answers a replace link naming the version the file holds now', async () => {
    const reply = await issue('old.bin', { mode: 'replace' });
    expect(reply.body).toMatchObject({
      mode: 'replace',
      expectedSha256: OLD_SHA,
    });
    const url = new URL(String(reply.body.url));
    expect(url.searchParams.get('replace')).toBe('1');
    expect(url.searchParams.get('expectedSha256')).toBe(OLD_SHA);
    expect((await eventsOf('upload_link_issued'))[0]).toMatchObject({
      mode: 'replace',
    });
  });

  it('names a given hash, in lower case, and refuses one already stale (409)', async () => {
    const given = await issue('old.bin', {
      mode: 'replace',
      expectedSha256: OLD_SHA.toUpperCase(),
    });
    expect(given.body.expectedSha256).toBe(OLD_SHA);
    const stale = await issue('old.bin', {
      mode: 'replace',
      expectedSha256: sha256Of('other'),
    });
    expect([stale.status, stale.code]).toEqual([409, 'SERVER_CONFLICT']);
  });

  it('refuses a replace link for a missing file (404) or a folder (400)', async () => {
    const missing = await issue('none.bin', { mode: 'replace' });
    expect([missing.status, missing.code]).toEqual([404, 'SERVER_NOT_FOUND']);
    fs.mkdirSync(path.join(up.dir, 'box'));
    const folder = await issue('box', { mode: 'replace' });
    expect([folder.status, folder.code]).toEqual([400, 'SERVER_NOT_A_FILE']);
  });

  it('is issued to an MCP key and a machine key, each named in the log', async () => {
    expect(
      (await issue('a.bin', { mode: 'create' }, ADMIN_BEARER)).status,
    ).toBe(200);
    expect((await issue('b.bin', { mode: 'create' }, MACHINE_KEY)).status).toBe(
      200,
    );
    expect(
      (await eventsOf('upload_link_issued')).map((e) => e.actor).sort(),
    ).toEqual(['admin@wire.test', 'primary']);
  });

  it('is refused to a share link (403) and outside the caller’s scopes', async () => {
    const shared = await issue(
      'new.bin',
      { mode: 'create' },
      { 'x-test-key': computePathKey(WIRE_SEEDS.primary, `/${at('')}`) },
    );
    expect([shared.status, shared.code]).toEqual([
      403,
      'SERVER_INSIDER_REQUIRED',
    ]);
    const denied = await up.mcp.wire.app.inject({
      method: 'POST',
      url: `/api/upload-link/${up.mcp.wire.rootUrl.slice(1)}/private/x.bin`,
      headers: { authorization: `Bearer ${MCP_KEYS.denied}` },
      payload: { mode: 'create' },
    });
    expect(denied.statusCode).toBe(403);
  });

  it('needs a public origin (501)', async () => {
    dropPublicOrigin();
    const reply = await issue('new.bin', { mode: 'create' }, ADMIN_BEARER);
    expect([reply.status, reply.code]).toEqual([501, 'SERVER_NOT_CONFIGURED']);
  });
});
