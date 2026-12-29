import { describe, expect, it } from 'vitest';

import type { ResolvedInsider, ResolvedKey } from '../config/types.js';
import {
  computeOutsiderKeyWithExpiry,
  computePathKey,
} from '../util/crypto.js';
import { computeFileLinkKey } from './fileLinkKeys.js';
import { verifyKey } from './keys.js';

const insiders: ResolvedInsider[] = [
  {
    email: 'a@example.com',
    seed: 'insider-seed',
    scopes: null,
    keyCreatedAt: null,
  },
];
const keys: ResolvedKey[] = [{ name: 'm', seed: 'machine-seed', scopes: null }];
const later = () => String(Date.now() + 60_000);

/** Verify a key for a path, as an insider's or a machine key's link. */
const verify = (path: string, key: string, exp: string, fileLinks = true) => [
  verifyKey([], path, key, exp, insiders, undefined, fileLinks),
  verifyKey(keys, path, key, exp, undefined, undefined, fileLinks),
];

describe('computeFileLinkKey', () => {
  it(
    'opens no path beneath it, no case variant and no sibling',
    {
      meta: {
        harm: 'access',
        catches: 'The link to one file opens other files.',
      },
    },
    () => {
      const exp = later();
      const key = computeFileLinkKey('insider-seed', '/r/JEEVES-SERVER', exp);
      for (const other of [
        '/r/JEEVES-SERVER/config.json',
        '/r/jeeves-server/config.json',
        '/r/jeeves-server',
        '/r/JEEVES-SERVER2',
        '/r',
      ])
        for (const result of verify(other, key, exp))
          expect(result.valid).toBe(false);
    },
  );

  it(
    'fails once expired, or with another expiry',
    { meta: { harm: 'access', catches: "A link's expiry can be changed." } },
    () => {
      const past = String(Date.now() - 1);
      const key = computeFileLinkKey('insider-seed', '/r/a.pdf', past);
      expect(verify('/r/a.pdf', key, past)[0].valid).toBe(false);
      const exp = later();
      const live = computeFileLinkKey('insider-seed', '/r/a.pdf', exp);
      expect(verify('/r/a.pdf', live, String(Number(exp) + 1))[0].valid).toBe(
        false,
      );
    },
  );

  it(
    'is no path share key, and no path share key is one',
    {
      meta: {
        harm: 'access',
        catches:
          'A download link works as a share link, or a share link as a download link.',
      },
    },
    () => {
      const exp = later();
      expect(computeFileLinkKey('insider-seed', '/r/a.pdf', exp)).not.toBe(
        computeOutsiderKeyWithExpiry('insider-seed', '/r/a.pdf', exp),
      );
      // A path share key keeps opening descendants: the fix is the link's own.
      const folder = computePathKey('insider-seed', '/r/dir');
      expect(verify('/r/dir/a.pdf', folder, exp)[0].valid).toBe(true);
    },
  );
});
