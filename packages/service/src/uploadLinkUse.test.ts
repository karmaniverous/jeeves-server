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
  return String(reply.body.url);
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
  it(
    'creates its file as the issuer, once',
    {
      meta: {
        harm: 'access',
        catches: 'An upload link can be used more than once.',
      },
    },
    async () => {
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
      expect(outcome(await useLink(url, OLD))).toEqual([
        409,
        'SERVER_CONFLICT',
      ]);
      expect(onDisk('new.bin')).toEqual(NEW);
    },
  );

  it(
    'is no credential once any part of it changes (401)',
    {
      meta: {
        harm: 'access',
        catches:
          'An upload link can be changed so that it writes another file.',
      },
    },
    async () => {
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
    },
  );

  it(
    'is ignored when the request carries another identity, which decides alone',
    {
      meta: {
        harm: 'access',
        catches:
          'An upload link raises the rights of someone who sends their own credential with it.',
      },
    },
    async () => {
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
      expect((await send({ authorization: 'Bearer nope' })).statusCode).toBe(
        401,
      );
      // A session of an insider outside the path is that insider: 403.
      setInsider('scopes', 'public');
      expect((await send(adminSession())).statusCode).toBe(403);
      expect(fs.existsSync(path.join(up.dir, 'new.bin'))).toBe(false);
    },
  );

  it(
    'is no credential once expired, or on another route (401)',
    {
      meta: {
        harm: 'access',
        catches:
          'An upload link works after it has expired, or for other functions.',
      },
    },
    async () => {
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
    },
  );

  it.each([
    ['a session', undefined],
    ['an MCP key', ADMIN_BEARER],
  ])(
    'checks the scopes of %s again when used (403)',
    {
      meta: {
        harm: 'access',
        catches:
          'An upload link works after its maker lost access to the folder.',
      },
    },
    async (_who, by) => {
      const url = await linkFor('new.bin', 'create', by);
      setInsider('scopes', 'public');
      expect(outcome(await useLink(url, NEW))).toEqual([
        403,
        'SERVER_OUT_OF_SCOPE',
      ]);
    },
  );
});
