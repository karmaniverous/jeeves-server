import { computePathKey } from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import { WIRE_SEEDS } from './test/wire/wireFixture.js';
import { MCP_KEYS } from './testing/mcpWire.js';
import {
  at,
  issue,
  OLD_SHA,
  up,
  useUploadFixture,
} from './testing/uploadWire.js';

useUploadFixture();

describe('uploadLink', () => {
  it(
    'is refused to a share link (403) and outside the caller’s scopes',
    {
      meta: {
        harm: 'access',
        catches:
          'An upload link is made for a folder that its maker may not write to.',
      },
    },
    async () => {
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
    },
  );

  it(
    'refuses to replace a version that is no longer there',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'The link replaces what someone else saved after the caller read the file.',
      },
    },
    async () => {
      const stale = { mode: 'replace', expectedSha256: '0'.repeat(64) };
      expect((await issue('old.bin', stale)).status).toBe(409);
      const current = { mode: 'replace', expectedSha256: OLD_SHA };
      expect((await issue('old.bin', current)).status).toBe(200);
    },
  );
});
