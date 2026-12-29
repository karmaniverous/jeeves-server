/**
 * What passes as an MCP key (Decisions 33, 38, 48, 59), through the real app (the wire harness's `registerServerApp`): a scoped insider's key opens what lies in its scopes alone; an invalid bearer token, a non-bearer `Authorization` scheme, the MCP key of an insider without a login seed, and an insider or machine key sent as a bearer token open nothing. The routes that take no MCP key are in `api/catalogAccess.test.ts`, credential precedence in `bearerPrecedence.test.ts`.
 */

import { computeInsiderKey } from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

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

/** The routes to try (`{root}`: the content root). */
const PROBES: Record<string, string> = {
  'public (authStatus)': '/api/auth/status',
  'content (fileContent)': '/api/file{root}/public/shared.md',
  'content outside /public (fileContent)': '/api/file{root}/private/secret.md',
};

/** Outcome: a status, plus the error code (errors) or `authenticated`. */
type Outcome = readonly [number, string | boolean];

const OK: Outcome = [200, ''];
const E401: Outcome = [401, 'SERVER_UNAUTHORIZED'];
const E403: Outcome = [403, 'SERVER_OUT_OF_SCOPE'];

/** The scoped insider's key: what lies in its scopes, and nothing else. */
const SCOPED_ROW: Record<string, Outcome> = {
  'public (authStatus)': [200, true],
  'content (fileContent)': OK,
  'content outside /public (fileContent)': E403,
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
    ["scoped insider's MCP key", `bearer ${MCP_KEYS.scoped}`, SCOPED_ROW],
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

/** Ask for a probe with an `Authorization` header. */
const send = (probe: string, authorization: string) =>
  mcp.wire.app.inject({
    method: 'GET',
    url: probe.replace('{root}', mcp.wire.rootUrl),
    headers: { authorization },
  });

const cases = MATRIX.flatMap(([label, header, row]) =>
  Object.entries(row).map(
    ([probe, outcome]) => [label, probe, header, outcome] as const,
  ),
);

describe('access matrix: bearer credentials', () => {
  it.each(cases)(
    '%s on %s',
    {
      meta: {
        harm: 'access',
        catches:
          "Something that is no MCP key passes as one, or a key opens a file outside its person's scopes.",
      },
    },
    async (_label, probe, header, outcome) => {
      const res = await send(PROBES[probe], header);
      const body = jsonBody<{ code: string; authenticated: boolean }>(res);
      const detail =
        res.statusCode >= 400
          ? body.code
          : probe.startsWith('public')
            ? body.authenticated
            : '';
      expect([res.statusCode, detail]).toEqual(outcome);
    },
  );
});
