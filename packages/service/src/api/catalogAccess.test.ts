/**
 * The access hook through the real app (`registerServerApp`): every catalog entry refuses a request without credentials (public entries excepted) or with one that its declaration in the catalog leaves out, also when every path segment is percent-encoded, since the entry comes from the route Fastify matched, not the raw URL; encoded `..` segments are refused before any credential, over real HTTP too; body and query paths with `..` are refused.
 *
 * @packageDocumentation
 */

import http from 'node:http';
import type { AddressInfo } from 'node:net';

import { SERVER_CATALOG } from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { WireApp } from '../test/wire/wireApp.js';
import { credentialFor } from '../test/wire/wireCredentials.js';
import { bearer } from '../testing/mcpClient.js';
import { MCP_KEYS, startMcpWire } from '../testing/mcpWire.js';

let wire: WireApp;

beforeAll(async () => {
  ({ wire } = await startMcpWire());
});

afterAll(async () => {
  await wire.close();
});

/** The content root's URL path without its leading slash. */
const root = () => wire.rootUrl.slice(1);

/** A URL for an entry: parameters filled, `*` a private file. */
const sampleUrl = (path: string) =>
  path.replace(/:[^/]+/gu, 'x').replace(/\*$/u, `${root()}/private/secret.md`);

/** Percent-encode the first character of every path segment. */
const encodeSegments = (url: string) =>
  url.replace(
    /\/([0-9A-Za-z])/gu,
    (_m, c: string) => `/%${c.charCodeAt(0).toString(16)}`,
  );

/** The entries that need a credential, and which kinds the catalog declares. */
const GUARDED = SERVER_CATALOG.entries.flatMap(
  ({ name, method, path, auth }) =>
    auth === 'none'
      ? []
      : [{ name, method, path, kinds: auth.schemes.map((s) => s.in) }],
);

const send = (method: string, url: string, headers = {}) =>
  wire.app.inject({
    method: method as 'GET',
    url,
    headers,
    ...(method === 'GET' || method === 'DELETE' ? {} : { payload: {} }),
  });

describe('every catalog entry, without credentials', () => {
  it.each(GUARDED)(
    '$name refuses $method $path',
    {
      meta: {
        harm: 'access',
        catches: 'A route can be used without any credential.',
      },
    },
    async (e) => {
      const plain = sampleUrl(e.path);
      for (const url of [plain, encodeSegments(plain)]) {
        const res = await send(e.method, url);
        expect([url, res.statusCode]).toEqual([url, 401]);
        expect(res.json<{ code: string }>().code).toBe('SERVER_UNAUTHORIZED');
      }
    },
  );
});

/** Where the answer says that this credential does not open the route. */
const REFUSED = [401, 403];

describe('every catalog entry, with a credential it does not take', () => {
  it.each(GUARDED.filter((e) => e.method !== 'GET'))(
    '$name refuses a share link: $method $path',
    {
      meta: {
        harm: 'access',
        catches: 'A share link, made for reading, can change something.',
      },
    },
    async (e) => {
      const target = `${root()}/public/shared.md`;
      const { query } = credentialFor(
        { share: 'path', path: `/${target}` },
        wire,
      );
      const url = e.path.replace(/:[^/]+/gu, 'x').replace(/\*$/u, target);
      const res = await send(e.method, `${url}?${query ?? ''}`);
      expect(REFUSED).toContain(res.statusCode);
    },
  );

  it.each(GUARDED.filter((e) => !e.kinds.includes('bearer')))(
    '$name refuses an MCP key: $method $path',
    {
      meta: {
        harm: 'access',
        catches:
          "Claude's key opens a route that is not one of its tools, such as the one that makes keys.",
      },
    },
    async (e) => {
      const res = await send(
        e.method,
        sampleUrl(e.path),
        bearer(MCP_KEYS.admin),
      );
      expect(REFUSED).toContain(res.statusCode);
    },
  );

  it.each(GUARDED.filter((e) => e.kinds.join() === 'cookie'))(
    '$name refuses a machine key: $method $path',
    {
      meta: {
        harm: 'access',
        catches:
          "A program's key does what only the person in their browser may, such as replacing their key.",
      },
    },
    async (e) => {
      const { query } = credentialFor({ machineKey: 'primary' }, wire);
      const res = await send(e.method, `${sampleUrl(e.path)}?${query ?? ''}`);
      expect(REFUSED).toContain(res.statusCode);
    },
  );

  it.each(
    GUARDED.filter((e) => e.method !== 'GET' && e.name !== 'receiveEvent'),
  )(
    "$name refuses an MCP key sent as a cloud environment's: $method $path",
    {
      meta: {
        harm: 'access',
        catches:
          'The key that a cloud environment adds to downloads also changes files.',
      },
    },
    async (e) => {
      const res = await send(e.method, sampleUrl(e.path), {
        'x-jeeves-event-key': MCP_KEYS.admin,
      });
      expect(REFUSED).toContain(res.statusCode);
    },
  );

  // Written out: taken from the access table, it would miss a wrong entry there.
  it.each([
    ['GET', '/config'],
    ['POST', '/config/apply'],
    ['GET', '/api/events'],
    ['POST', '/api/event-link'],
    ['GET', '/api/system-status'],
  ])(
    '%s %s refuses a person with limited scopes',
    {
      meta: {
        harm: 'access',
        catches:
          'A person who may see only some folders reads or changes the config, or the log of events.',
      },
    },
    async (method, url) => {
      const { headers } = credentialFor({ session: 'scoped' }, wire);
      const res = await send(method, url, headers);
      expect(res.statusCode).toBe(403);
    },
  );
});

describe('.. segments', () => {
  it.each(['raw', 'file', 'path', 'export'])(
    'refuses an encoded .. on /api/%s before any credential',
    {
      meta: {
        harm: 'access',
        catches:
          'An encoded ".." leads out of the folder that the check looked at.',
      },
    },
    async (route) => {
      const res = await send(
        'GET',
        `/%61pi/${route}/${root()}/public%2F%2e%2e%2Fprivate/secret.md`,
      );
      expect(res.statusCode).toBe(400);
      expect(res.json<{ code: string }>().code).toBe('SERVER_INVALID_PATH');
    },
  );

  it(
    'refuses /%61pi/raw/<root>/%2e%2e/... over real HTTP',
    {
      meta: {
        harm: 'access',
        catches:
          'An encoded ".." leads out of the folder when it arrives over a real connection.',
      },
    },
    async () => {
      await wire.app.listen({ port: 0, host: '127.0.0.1' });
      const { port } = wire.app.server.address() as AddressInfo;
      const last = root().split('/').at(-1) ?? '';
      const reply = await new Promise<{ status: number; body: string }>(
        (resolve, reject) => {
          http
            .get(
              {
                host: '127.0.0.1',
                port,
                path: `/%61pi/raw/${root()}/%2e%2e/${last}/private/secret.md`,
              },
              (res) => {
                let body = '';
                res.on('data', (chunk: Buffer) => (body += chunk.toString()));
                res.on('end', () => {
                  resolve({ status: res.statusCode ?? 0, body });
                });
              },
            )
            .on('error', reject);
        },
      );
      expect(reply.status).toBe(400);
      expect(reply.body).toContain('SERVER_INVALID_PATH');
    },
  );

  const session = () => credentialFor({ session: 'admin' }, wire).headers;

  it.each([
    ['share', '/api/share', { path: '' }],
    ['shareFor', '/api/util/share-for', { path: '', insiders: [] }],
  ])(
    '%s refuses a body path with a dot segment',
    {
      meta: {
        harm: 'access',
        catches:
          'A path in a request\'s body leads out of the allowed folder through "..".',
      },
    },
    async (_name, url, body) => {
      const dotSegments = [
        '..',
        '.',
        '%2e%2e',
        '%2E%2e',
        '%2e',
        '.%2e',
        '%2E.',
      ];
      for (const dots of dotSegments) {
        const path = `/${root()}/public/${dots}/private/secret.md`;
        const res = await wire.app.inject({
          method: 'POST',
          url,
          headers: session(),
          payload: { ...body, path },
        });
        expect([path, res.statusCode]).toEqual([path, 400]);
        expect(res.json<{ code: string }>().code).toBe('SERVER_INVALID_PATH');
      }
    },
  );
});
