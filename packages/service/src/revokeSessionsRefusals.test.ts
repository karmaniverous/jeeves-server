import fs from 'node:fs';

import { describe, expect, it } from 'vitest';

import { getConfig } from './config/index.js';
import { oldSession, useRevokeWire } from './testing/revokeWire.js';

const { revoke } = useRevokeWire();

/** The config file's text. */
const configText = () => fs.readFileSync(getConfig().configPath, 'utf8');

describe('revokeSessions: all insiders', () => {
  it.each([
    ['missing', undefined],
    ['wrong', 'other.test'],
    ['a port', 'wire.test:443'],
  ])(
    'needs confirmHost (%s: 400, nothing written)',
    {
      meta: {
        harm: 'outage',
        catches:
          'Everybody is signed out by one press, without the question that comes first.',
      },
    },
    async (_name, host) => {
      const before = configText();
      const res = await revoke(oldSession('admin'), {
        target: 'all',
        ...(host === undefined ? {} : { confirmHost: host }),
      });
      expect([res.statusCode, res.json<{ code: string }>().code]).toEqual([
        400,
        'SERVER_INVALID_REQUEST',
      ]);
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(configText()).toBe(before);
    },
  );

  it(
    'refuses a scoped insider (403, nothing written)',
    {
      meta: {
        harm: 'access',
        catches: 'A person with limited scopes can sign everybody out.',
      },
    },
    async () => {
      const before = configText();
      const res = await revoke(oldSession('scoped'), {
        target: 'all',
        confirmHost: 'wire.test',
      });
      expect([res.statusCode, res.json<{ code: string }>().code]).toEqual([
        403,
        'SERVER_FORBIDDEN',
      ]);
      expect(configText()).toBe(before);
    },
  );
});
