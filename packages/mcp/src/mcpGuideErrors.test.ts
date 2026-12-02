/**
 * The guide's errors table against core's error contract: each code is listed with the status the server sends it with, and every server code is either in the table or named here as one no MCP tool can answer, with the reason. A new error code fails this test until it is placed.
 */

import {
  SERVER_ERROR_CODES,
  SERVER_ERROR_STATUS,
} from '@karmaniverous/jeeves-server-core/catalog';
import { expect, it } from 'vitest';

import { MCP_GUIDE_SECTIONS } from './mcpGuide.js';

const MCP_ERRORS_SECTION = MCP_GUIDE_SECTIONS.errors;

/** The codes no MCP tool answers, and why. */
const NOT_FOR_AN_MCP_KEY: Readonly<Record<string, string>> = {
  SERVER_INSIDER_REQUIRED:
    'a share credential on an insider route; an MCP key is an identity',
  SERVER_EXPORT_UNSUPPORTED: 'export routes only',
  SERVER_ARCHIVE_TOO_LARGE: 'archive exports only',
  SERVER_RUNNER_UNAVAILABLE: 'the runner proxy only',
  SERVER_MACHINE_KEY_NOT_ROTATABLE: 'key rotation only',
  SERVER_EMAIL_UNAVAILABLE: 'email sign-in only',
  SERVER_INTERNAL_KEY_MISSING: 'sharing and exports only',
  SERVER_SIGN_IN_REJECTED: 'sign-in only',
  SERVER_OAUTH_REFRESH_FAILED: 'OAuth only',
};

/** Each row's `SERVER_*` codes and its status. */
const rows = [...MCP_ERRORS_SECTION.matchAll(/^\| (.+?) \| (\d{3}) \|/gm)].map(
  ([, codes, status]) => ({
    codes: codes.match(/SERVER_[A-Z_]+/g) ?? [],
    status: Number(status),
  }),
);
const listed = rows.flatMap((r) => r.codes);

it('reads every row of the table', () => {
  const lines = MCP_ERRORS_SECTION.split('\n').filter((l) =>
    l.startsWith('| `'),
  );
  expect(rows).toHaveLength(lines.length);
});

it('gives each code the status the server sends it with', () => {
  for (const { codes, status } of rows)
    for (const code of codes)
      expect([
        code,
        SERVER_ERROR_STATUS[code as keyof typeof SERVER_ERROR_STATUS],
      ]).toEqual([code, status]);
});

it('lists every server code an MCP tool can answer, and only real ones', () => {
  expect(
    listed.filter((c) => !SERVER_ERROR_CODES.includes(c as never)),
  ).toEqual([]);
  expect(
    SERVER_ERROR_CODES.filter(
      (c) => !listed.includes(c) && !(c in NOT_FOR_AN_MCP_KEY),
    ),
  ).toEqual([]);
  expect(
    Object.keys(NOT_FOR_AN_MCP_KEY).filter((c) => listed.includes(c)),
  ).toEqual([]);
});
