/**
 * Using upload links (#359; Decisions 97, 105, 113), through the real app: a PUT to a link's URL with no other credential creates or replaces its one path as the issuer; a second use answers 409 (the replace link again only once the file is back at the signed version, an accepted gap); a link changed in any part, expired, or sent to another route is no credential (401); rotating the seed that signed it ends it (an MCP key's MCP seed, an insider's login seed, a machine key's seed); the issuer's current scopes and the MCP fence are checked again on use.
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import {
  at,
  eventsOf,
  issue,
  OLD,
  onDisk,
  patchConfig,
  up,
  useLink,
  useUploadFixture,
} from './testing/uploadWire.js';
import {
  ADMIN_BEARER,
  adminSession,
  type CallHeaders,
  MACHINE_KEY,
} from './testing/wireCalls.js';
import { sha256Of } from './util/fileSha256.js';

useUploadFixture();

const NEW = Buffer.from('new bytes\n');

/**
 * Issue a link and answer its URL.
 *
 * @param rel - The file under `up/`.
 * @param mode - `create` or `replace`.
 * @param headers - The issuer.
 * @returns The URL.
 */
async function linkFor(
  rel: string,
  mode: 'create' | 'replace',
  headers: CallHeaders = adminSession(),
): Promise<string> {
  const reply = await issue(rel, { mode }, headers);
  expect(reply.status).toBe(200);
  return String(reply.body['url']);
}

/** A link's URL with one query parameter set (or removed, for null). */
function withParam(url: string, name: string, value: string | null): string {
  const changed = new URL(url);
  if (value === null) changed.searchParams.delete(name);
  else changed.searchParams.set(name, value);
  return changed.toString();
}

/**
 * Set a field of the admin insider's config entry.
 *
 * @param field - The field.
 * @param value - Its new value.
 */
const setInsider = (field: string, value: string) => {
  patchConfig((c) => {
    c.insiders[WIRE_EMAILS.admin] = {
      ...c.insiders[WIRE_EMAILS.admin],
      [field]: value,
    };
  });
};

/** [status, code] of a reply. */
const outcome = (r: { status: number; code: string | undefined }) => [
  r.status,
  r.code,
];

describe('an upload link', () => {
  it('creates its file as the issuer, once', async () => {
    const url = await linkFor('new.bin', 'create', ADMIN_BEARER);
    const first = await useLink(url, NEW);
    expect([first.status, first.body]).toEqual([
      200,
      { created: `/${at('new.bin')}`, size: NEW.length },
    ]);
    expect(onDisk('new.bin')).toEqual(NEW);
    expect((await eventsOf('path_created'))[0]).toMatchObject({
      actor: WIRE_EMAILS.admin,
    });
    expect(outcome(await useLink(url, OLD))).toEqual([409, 'SERVER_CONFLICT']);
    expect(onDisk('new.bin')).toEqual(NEW);
  });

  it('replaces its file over the signed version, once', async () => {
    const url = await linkFor('old.bin', 'replace', MACHINE_KEY);
    const first = await useLink(url, NEW);
    expect([first.status, first.body]).toEqual([
      200,
      {
        replaced: `/${at('old.bin')}`,
        size: NEW.length,
        sha256: sha256Of(NEW),
      },
    ]);
    expect((await eventsOf('file_replaced'))[0]).toMatchObject({
      actor: 'primary',
    });
    expect(outcome(await useLink(url, OLD))).toEqual([409, 'SERVER_CONFLICT']);
    expect(onDisk('old.bin')).toEqual(NEW);
  });

  it('replaces again once the file is back at the signed version (accepted gap)', async () => {
    const url = await linkFor('old.bin', 'replace');
    expect((await useLink(url, NEW)).status).toBe(200);
    const back = await up.mcp.wire.app.inject({
      method: 'PUT',
      url: `/api/upload/${at('old.bin')}?replace=1&expectedSha256=${sha256Of(NEW)}`,
      headers: {
        ...adminSession(),
        'content-type': 'application/octet-stream',
      },
      payload: OLD,
    });
    expect(back.statusCode).toBe(200);
    expect((await useLink(url, NEW)).status).toBe(200);
  });

  it('is no credential once any part of it changes (401)', async () => {
    const create = await linkFor('new.bin', 'create');
    const replace = await linkFor('old.bin', 'replace');
    const exp = new URL(create).searchParams.get('exp') ?? '';
    const changed = [
      create.replace('/new.bin?', '/other.bin?'),
      create.replace('/new.bin?', '/NEW.bin?'),
      withParam(create, 'exp', String(Number(exp) + 1)),
      withParam(create, 'replace', '1'),
      // With the hash too, so only the key can refuse it: mode is signed.
      withParam(
        withParam(create, 'replace', '1'),
        'expectedSha256',
        sha256Of(NEW),
      ),
      withParam(replace, 'expectedSha256', sha256Of(NEW)),
      withParam(withParam(replace, 'replace', null), 'expectedSha256', null),
    ];
    for (const url of changed)
      expect([url, ...outcome(await useLink(url, NEW))]).toEqual([
        url,
        401,
        'SERVER_UNAUTHORIZED',
      ]);
    expect(onDisk('old.bin')).toEqual(OLD);
  });

  it('is ignored when the request carries another identity, which decides alone', async () => {
    const url = await linkFor('new.bin', 'create');
    const { pathname, search } = new URL(url);
    const send = (headers: Record<string, string>) =>
      up.mcp.wire.app.inject({
        method: 'PUT',
        url: `${pathname}${search}`,
        headers: { ...headers, 'content-type': 'application/octet-stream' },
        payload: NEW,
      });
    // An invalid bearer token is 401, whatever the link says.
    expect((await send({ authorization: 'Bearer nope' })).statusCode).toBe(401);
    // A session of an insider outside the path is that insider: 403.
    setInsider('scopes', 'public');
    expect((await send(adminSession())).statusCode).toBe(403);
    expect(fs.existsSync(path.join(up.dir, 'new.bin'))).toBe(false);
  });

  it('is no credential with a field repeated (401), never a server error', async () => {
    const url = await linkFor('old.bin', 'replace');
    const sha = new URL(url).searchParams.get('expectedSha256') ?? '';
    for (const repeated of [
      `${url}&expectedSha256=${sha}`,
      `${url}&replace=1`,
      `${url}&exp=${new URL(url).searchParams.get('exp') ?? ''}`,
    ])
      expect(outcome(await useLink(repeated, NEW))).toEqual([
        401,
        'SERVER_UNAUTHORIZED',
      ]);
    expect(onDisk('old.bin')).toEqual(OLD);
  });

  it('is no credential once expired, or on another route (401)', async () => {
    const url = await linkFor('old.bin', 'replace');
    expect(
      outcome(
        await useLink(withParam(url, 'exp', String(Date.now() - 1)), NEW),
      ),
    ).toEqual([401, 'SERVER_UNAUTHORIZED']);
    const { search } = new URL(url);
    for (const other of [
      `/api/raw/${at('old.bin')}${search}`,
      `/api/file/${at('old.bin')}${search}`,
    ]) {
      const res = await up.mcp.wire.app.inject({ url: other });
      expect([other, res.statusCode]).toEqual([other, 401]);
    }
  });

  it('ends when the seed that signed it is rotated', async () => {
    const mcp = await linkFor('a.bin', 'create', ADMIN_BEARER);
    const login = await linkFor('b.bin', 'create');
    const machine = await linkFor('c.bin', 'create', MACHINE_KEY);
    setInsider('mcpSeed', 'rotated-mcp-seed');
    expect(outcome(await useLink(mcp, NEW))).toEqual([
      401,
      'SERVER_UNAUTHORIZED',
    ]);
    // Rotate MCP key leaves a browser's link alone.
    expect((await useLink(login, NEW)).status).toBe(200);
    patchConfig((c) => {
      c.keys['primary'] = 'rotated-machine-seed';
    });
    expect(outcome(await useLink(machine, NEW))).toEqual([
      401,
      'SERVER_UNAUTHORIZED',
    ]);
  });

  it('ends when the insider’s login seed is rotated (Rotate share key)', async () => {
    const login = await linkFor('b.bin', 'create');
    setInsider('seed', 'rotated-login-seed');
    expect(outcome(await useLink(login, NEW))).toEqual([
      401,
      'SERVER_UNAUTHORIZED',
    ]);
  });

  it.each(['self', 'all'])(
    'ends a browser’s link when it revokes sessions (%s)',
    async (target) => {
      const login = await linkFor('b.bin', 'create');
      const machine = await linkFor('c.bin', 'create', MACHINE_KEY);
      const revoked = await up.mcp.wire.app.inject({
        method: 'POST',
        url: '/api/revoke-sessions',
        headers: adminSession(),
        payload: { target, confirmHost: 'wire.test' },
      });
      expect(revoked.statusCode).toBe(200);
      expect(outcome(await useLink(login, NEW))).toEqual([
        401,
        'SERVER_UNAUTHORIZED',
      ]);
      // A machine key's link is not a session's.
      expect((await useLink(machine, NEW)).status).toBe(200);
      // A browser signed in since then gets a link that works.
      const cookie = revoked.cookies.find((c) => c.name === 'jeeves_session');
      const fresh = await linkFor('d.bin', 'create', {
        cookie: `jeeves_session=${cookie?.value ?? ''}`,
      });
      expect((await useLink(fresh, NEW)).status).toBe(200);
    },
  );

  it('checks the issuer’s scopes again when used (403)', async () => {
    const url = await linkFor('new.bin', 'create');
    setInsider('scopes', 'public');
    expect(outcome(await useLink(url, NEW))).toEqual([
      403,
      'SERVER_OUT_OF_SCOPE',
    ]);
  });

  it('checks the MCP fence again when an MCP key issued it (403)', async () => {
    const url = await linkFor('new.bin', 'create', ADMIN_BEARER);
    const browserUrl = await linkFor('other.bin', 'create');
    patchConfig((c) => {
      c.mcp['scopes'] = { deny: [`${up.mcp.wire.rootUrl}/up/**`] };
    });
    expect(outcome(await useLink(url, NEW))).toEqual([
      403,
      'SERVER_OUT_OF_SCOPE',
    ]);
    // The fence is the MCP key's alone.
    expect((await useLink(browserUrl, NEW)).status).toBe(200);
  });
});
