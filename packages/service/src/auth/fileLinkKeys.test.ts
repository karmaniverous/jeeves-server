/**
 * Download-link keys (Decision 43; T30, #351 finding 1): valid for exactly
 * the file signed, as spelt, until they expire; never for a path beneath
 * it, a case variant or a sibling, and never a path share key.
 */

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
  it('opens exactly the file it was signed for, by an insider or a machine key', () => {
    const exp = later();
    for (const [seed, i] of [
      ['insider-seed', 0],
      ['machine-seed', 1],
    ] as const) {
      const key = computeFileLinkKey(seed, '/r/Dir/Report.PDF', exp);
      expect(verify('/r/Dir/Report.PDF', key, exp)[i]).toMatchObject({
        valid: true,
        mode: 'outsider',
        matchedPath: '/r/Dir/Report.PDF',
      });
    }
  });

  it('counts only where download links do', () => {
    const exp = later();
    for (const [i, seed] of [
      [0, 'insider-seed'],
      [1, 'machine-seed'],
    ] as const) {
      const key = computeFileLinkKey(seed, '/r/a.md', exp);
      expect(verify('/r/a.md', key, exp, false)[i].valid).toBe(false);
    }
  });

  it('opens no path beneath it, no case variant and no sibling', () => {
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
  });

  it('refuses an expiry that is more than digits', () => {
    const exp = later();
    const far = '9999999999999';
    const key = computeFileLinkKey('insider-seed', `/r/a|${far}`, exp);
    // Signed over "r/a|<far>|<exp>": the text of "r/a" with expiry "<far>|<exp>".
    for (const result of verify('/r/a', key, `${far}|${exp}`))
      expect(result.valid).toBe(false);
    expect(verify(`/r/a|${far}`, key, `${exp} `)[0].valid).toBe(false);
    expect(verify(`/r/a|${far}`, key, exp)[0].valid).toBe(true);
  });

  it('fails once expired, or with another expiry', () => {
    const past = String(Date.now() - 1);
    const key = computeFileLinkKey('insider-seed', '/r/a.pdf', past);
    expect(verify('/r/a.pdf', key, past)[0].valid).toBe(false);
    const exp = later();
    const live = computeFileLinkKey('insider-seed', '/r/a.pdf', exp);
    expect(verify('/r/a.pdf', live, String(Number(exp) + 1))[0].valid).toBe(
      false,
    );
  });

  it('is no path share key, and no path share key is one', () => {
    const exp = later();
    expect(computeFileLinkKey('insider-seed', '/r/a.pdf', exp)).not.toBe(
      computeOutsiderKeyWithExpiry('insider-seed', '/r/a.pdf', exp),
    );
    // A path share key keeps opening descendants: the fix is the link's own.
    const folder = computePathKey('insider-seed', '/r/dir');
    expect(verify('/r/dir/a.pdf', folder, exp)[0].valid).toBe(true);
  });
});

describe('a download link bound to a grant (spec 3.19 §5.4)', () => {
  const EXP = '4102444800000';

  it('is signed under its own label, over the grant id', () => {
    // Computed outside this code: HMAC-SHA256 under the seed derived for
    // jeeves-server:grant-file-link, over "d/a.md|<exp>|g-1", cut to 32.
    expect(computeFileLinkKey('seed', '/d/a.md', EXP, 'g-1')).toBe(
      '46f154477c6124f1bdeae6540e17f58e',
    );
    expect(computeFileLinkKey('seed', '/d/a.md', EXP, 'g-2')).not.toBe(
      '46f154477c6124f1bdeae6540e17f58e',
    );
    expect(computeFileLinkKey('seed', '/d/a.md', EXP)).not.toBe(
      '46f154477c6124f1bdeae6540e17f58e',
    );
  });
});
