import {
  computeInsiderKey,
  computePathKey,
} from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import { WIRE_SEEDS } from './test/wire/wireFixture.js';
import { MCP_KEYS } from './testing/mcpWire.js';
import {
  bearer,
  MACHINE,
  SESSIONS,
  tools,
  TOOLS_MCP,
  useToolsFixture,
} from './testing/toolsWire.js';
import { call, type CallHeaders } from './testing/wireCalls.js';

useToolsFixture();

const get = (url: string, headers: CallHeaders = {}) =>
  call(tools.mcp.wire.app, 'GET', url, headers);

/** Both files' statuses for a caller, by the names without a version. */
const both = async (headers: CallHeaders) => [
  (await get('/jeeves-tools/jeeves-admin.zip', headers)).status,
  (await get('/jeeves-tools/jeeves-tools.tgz', headers)).status,
];

const inKey = (key: string): CallHeaders => ({ 'x-test-key': key });

describe('who gets the files', () => {
  it.each<[string, () => CallHeaders]>([
    ['a session allowed another path', SESSIONS.elsewhere],
    ['a session denied it', SESSIONS.noTools],
    ['an MCP key allowed another path', () => bearer(MCP_KEYS.scoped)],
    ['an MCP key denied it', () => bearer(TOOLS_MCP.noTools)],
    ['a machine key denied it', () => bearer(MACHINE.noTools)],
    [
      'a machine key allowed another path',
      () => inKey(MACHINE.scopedElsewhere),
    ],
    ['the server’s own key', () => bearer(MACHINE.internal)],
    ['the server’s own key in the address', () => inKey(MACHINE.internal)],
  ])(
    'refuses %s (403)',
    {
      meta: {
        harm: 'access',
        catches: 'Someone without access to jeeves-tools can download it.',
      },
    },
    async (_who, headers) => {
      expect(await both(headers())).toEqual([403, 403]);
    },
  );

  it.each<[string, () => CallHeaders]>([
    ['no credential', () => ({})],
    ['an unknown key', () => inKey('0'.repeat(32))],
    ['an unknown bearer token', () => bearer('0'.repeat(32))],
    ['a machine key’s seed', () => bearer(WIRE_SEEDS.primary)],
    [
      'an insider’s share key as a bearer token',
      () => bearer(computeInsiderKey(WIRE_SEEDS.admin)),
    ],
    [
      'an insider’s share key in the address',
      () => inKey(computeInsiderKey(WIRE_SEEDS.admin)),
    ],
    [
      'an insider’s share link for the path',
      () =>
        inKey(
          computePathKey(WIRE_SEEDS.admin, '/jeeves-tools/jeeves-tools.tgz'),
        ),
    ],
    [
      'a machine key’s share link for the path',
      () =>
        inKey(
          computePathKey(WIRE_SEEDS.primary, '/jeeves-tools/jeeves-tools.tgz'),
        ),
    ],
  ])(
    'answers %s with 401',
    {
      meta: {
        harm: 'access',
        catches: 'jeeves-tools can be downloaded without a credential.',
      },
    },
    async (_who, headers) => {
      expect(await both(headers())).toEqual([401, 401]);
    },
  );

  it(
    'opens no other file to a caller allowed only /jeeves-tools/**',
    {
      meta: {
        harm: 'access',
        catches: 'Permission to download jeeves-tools also opens other files.',
      },
    },
    async () => {
      const file = `/api/raw${tools.mcp.wire.rootUrl}/doc.md`;
      expect((await get(file, inKey(MACHINE.ci))).status).toBe(403);
      expect((await get(file, SESSIONS.toolsOnly())).status).toBe(403);
    },
  );
});
