/**
 * The access matrix for bearer credentials (3.17 T8; Decisions 33, 38, 48, 59) through the real app (the wire harness's `registerServerApp`): every access class against an unscoped insider's MCP key, a scoped insider's, an invalid bearer token, a non-bearer `Authorization` scheme, an MCP key of an insider without a login seed, and an insider or machine key sent as a bearer token. The MCP fence and credential precedence are in `mcpFenceAccess.test.ts`.
 */

import { createHash } from 'node:crypto';

import { computeInsiderKey } from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { INVALID_BEARER_ERROR } from './api/accessHook.js';
import { MCP_KEY_ROUTE_ERROR } from './api/identityAccess.js';
import { WIRE_SEEDS } from './test/wire/wireFixture.js';
import {
  jsonBody,
  MCP_KEYS,
  type McpWire,
  startMcpWire,
} from './testing/mcpWire.js';

let mcp: McpWire;

beforeAll(async () => {
  mcp = await startMcpWire();
});

afterAll(async () => {
  await mcp.wire.close();
});

type Method = 'GET' | 'POST' | 'PUT';

/** A class representative: method, URL (`{root}`: content root) and body. */
interface Probe {
  method: Method;
  url: string;
  payload?: Record<string, unknown>;
}

/** Each access class (and option) by a real entry. */
const PROBES: Record<string, Probe> = {
  'public (authStatus)': { method: 'GET', url: '/api/auth/status' },
  'navigation (browse)': { method: 'GET', url: '/api/path{root}/public' },
  'navigation (drives)': { method: 'GET', url: '/api/drives' },
  'content (fileContent)': {
    method: 'GET',
    url: '/api/file{root}/public/shared.md',
  },
  'content (raw)': { method: 'GET', url: '/api/raw{root}/public/shared.md' },
  'content+insider (fileWrite)': {
    method: 'PUT',
    url: '/api/file{root}/public/shared.md',
    // The file's own text, written over the version read (Decision 78).
    payload: {
      content: '# Shared\n',
      expectedSha256: createHash('sha256').update('# Shared\n').digest('hex'),
    },
  },
  'insider (resolvePath)': {
    method: 'GET',
    url: '/api/resolve-path?fsPath={fsroot}%2Fpublic%2Fshared.md',
  },
  'content, no mcpKey (export)': {
    method: 'GET',
    url: '/api/export{root}/public/shared.md?format=pdf',
  },
  'content+insider, no mcpKey (fileMutate)': {
    method: 'POST',
    url: '/api/file{root}/public/shared.md',
    payload: { action: 'toggle-checkbox', index: 0 },
  },
  'insider, no mcpKey (share)': {
    method: 'POST',
    url: '/api/share',
    payload: { path: '{root}/public/shared.md' },
  },
  'insider, loginSeedKey (shareFor)': {
    method: 'POST',
    url: '/api/util/share-for',
    payload: { path: '{root}/public/shared.md', insiders: [] },
  },
  'insider, noScopedMachineKey (oauthStatus)': {
    method: 'GET',
    url: '/api/oauth/status?provider=wire&account=me',
  },
  'admin (config)': { method: 'GET', url: '/config' },
  'admin (listEvents)': { method: 'GET', url: '/api/events' },
};

/** Outcome: a status, plus the error code (errors) or `authenticated`. */
type Outcome = readonly [number, string | boolean];

const OK: Outcome = [200, ''];
const E401: Outcome = [401, 'SERVER_UNAUTHORIZED'];
const E403: Outcome = [403, 'SERVER_FORBIDDEN'];

/** An MCP key's row: admitted on the MCP entries, 403 elsewhere. */
const MCP_ROW: Record<string, Outcome> = {
  'public (authStatus)': [200, true],
  'navigation (browse)': OK,
  'navigation (drives)': OK,
  'content (fileContent)': OK,
  'content (raw)': OK,
  'content+insider (fileWrite)': OK,
  'insider (resolvePath)': OK,
  'content, no mcpKey (export)': E403,
  'content+insider, no mcpKey (fileMutate)': E403,
  'insider, no mcpKey (share)': E403,
  'insider, loginSeedKey (shareFor)': E403,
  'insider, noScopedMachineKey (oauthStatus)': E403,
  'admin (config)': E403,
  'admin (listEvents)': E403,
};

/** A refused bearer token: anonymous on public entries, 401 elsewhere. */
const REFUSED_ROW: Record<string, Outcome> = Object.fromEntries(
  Object.keys(PROBES).map((p) => [
    p,
    p.startsWith('public') ? [200, false] : E401,
  ]),
);

/** Credential rows: the `Authorization` header and the expected outcomes. */
const MATRIX: readonly (readonly [string, string, Record<string, Outcome>])[] =
  [
    ["unscoped insider's MCP key", `Bearer ${MCP_KEYS.admin}`, MCP_ROW],
    ["scoped insider's MCP key", `bearer ${MCP_KEYS.scoped}`, MCP_ROW],
    ['invalid bearer token', `Bearer ${'0'.repeat(64)}`, REFUSED_ROW],
    ['empty bearer token', 'Bearer', REFUSED_ROW],
    [
      'MCP key of an insider without a login seed',
      `Bearer ${MCP_KEYS.noSeed}`,
      REFUSED_ROW,
    ],
    [
      'insider key as a bearer token',
      `Bearer ${computeInsiderKey(WIRE_SEEDS.admin)}`,
      REFUSED_ROW,
    ],
    [
      'machine insider key as a bearer token',
      `Bearer ${computeInsiderKey(WIRE_SEEDS.primary)}`,
      REFUSED_ROW,
    ],
    [
      'machine seed as a bearer token',
      `Bearer ${WIRE_SEEDS.primary}`,
      REFUSED_ROW,
    ],
    // Another scheme is no bearer credential: as with no credential.
    ['Basic authorization', `Basic ${MCP_KEYS.admin}`, REFUSED_ROW],
  ];

/**
 * Send a probe with an `Authorization` header.
 *
 * @param probe - The probe.
 * @param authorization - The header.
 * @returns The response.
 */
function send(probe: Probe, authorization: string) {
  const fill = (s: string) =>
    s
      .replaceAll('{root}', mcp.wire.rootUrl)
      .replaceAll('{fsroot}', encodeURIComponent(mcp.wire.contentDir));
  return mcp.wire.app.inject({
    method: probe.method,
    url: fill(probe.url),
    headers: { authorization },
    ...(probe.payload
      ? { payload: JSON.parse(fill(JSON.stringify(probe.payload))) as object }
      : {}),
  });
}

const cases = MATRIX.flatMap(([label, header, row]) =>
  Object.entries(row).map(
    ([probe, outcome]) => [label, probe, header, outcome] as const,
  ),
);

describe('access matrix: bearer credentials', () => {
  it.each(cases)('%s on %s', async (_label, probe, header, outcome) => {
    const res = await send(PROBES[probe], header);
    const body = jsonBody<{ code: string; authenticated: boolean }>(res);
    const detail =
      res.statusCode >= 400
        ? body.code
        : probe.startsWith('public')
          ? body.authenticated
          : '';
    expect([res.statusCode, detail]).toEqual(outcome);
  });

  it('names the reason in each refusal', async () => {
    const forbidden = await send(
      PROBES['insider, no mcpKey (share)'],
      `Bearer ${MCP_KEYS.admin}`,
    );
    expect(forbidden.json<{ message: string }>().message).toBe(
      MCP_KEY_ROUTE_ERROR,
    );
    const invalid = await send(
      PROBES['content (raw)'],
      `Bearer ${'0'.repeat(64)}`,
    );
    expect(invalid.json<{ message: string }>().message).toBe(
      INVALID_BEARER_ERROR,
    );
  });

  it("authStatus reports the MCP key's insider, never as an admin", async () => {
    const res = await send(
      PROBES['public (authStatus)'],
      `Bearer ${MCP_KEYS.admin}`,
    );
    expect(res.json()).toEqual({
      authenticated: true,
      email: 'admin@wire.test',
      isInsider: true,
      isAdmin: false,
      keyCreatedAt: '2026-01-01T00:00:00.000Z',
      searchEnabled: true,
      via: 'mcpKey',
    });
  });
});
