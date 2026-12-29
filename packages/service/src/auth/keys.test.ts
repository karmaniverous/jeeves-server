import { describe, expect, it } from 'vitest';

import {
  computeDeepShareKey,
  computePathKey,
  type DeepShareParams,
} from '../util/crypto.js';
import { _pathMatchesScopes as pathMatchesScopes, verifyKey } from './keys.js';

describe('pathMatchesScopes', () => {
  it(
    'explicit deny overrides named allow',
    {
      meta: {
        harm: 'access',
        catches: 'A denied folder is open because a wider rule allows it.',
      },
    },
    () => {
      expect(
        pathMatchesScopes('/d/repos/secret/code.ts', {
          allow: ['/d/repos/**'],
          deny: [],
          explicitAllow: [],
          explicitDeny: ['/d/repos/secret/**'],
        }),
      ).toBe(false);
    },
  );

  it(
    'a deny holds however the path is spelled',
    {
      meta: {
        harm: 'access',
        catches: 'A denied folder opens when its name has a capital in it.',
      },
    },
    () => {
      expect(
        pathMatchesScopes('/r/HR/pay.md', {
          allow: ['/**'],
          deny: ['/r/HR/**'],
          explicitAllow: [],
          explicitDeny: [],
        }),
      ).toBe(false);
    },
  );
});

describe('verifyKey, share links', () => {
  const seed = 'machine-seed';
  const machine = { name: 'machine', seed, scopes: null };
  const target = '/r/docs/a.md';

  /** Whether a deep link opens the target: made for `made`, sent as `sent`. */
  const deepOpens = (made: DeepShareParams, sent = made) =>
    verifyKey(
      [machine],
      target,
      computeDeepShareKey(seed, target, made),
      sent.exp,
      [],
      {
        d: String(sent.depth),
        dirs: sent.dirs ? '1' : '0',
        s: sent.stack,
      },
    ).valid;

  it(
    'a deep link ends at its expiry',
    {
      meta: {
        harm: 'access',
        catches: 'A shared link with an end date never ends.',
      },
    },
    () => {
      const link = { depth: 1, dirs: false, stack: '' };
      const at = (ms: number) => ({ ...link, exp: String(Date.now() + ms) });
      expect(deepOpens(at(60_000))).toBe(true);
      expect(deepOpens(at(-60_000))).toBe(false);
    },
  );

  it(
    'a plain link opens nothing with deep parameters added',
    {
      meta: {
        harm: 'access',
        catches:
          'Someone with a link to one page opens the pages it links to as well.',
      },
    },
    () => {
      const plain = computePathKey(seed, target);
      const added = { d: '9', dirs: '1', s: '' };
      expect(verifyKey([machine], target, plain, undefined).valid).toBe(true);
      expect(
        verifyKey([machine], target, plain, undefined, [], added).valid,
      ).toBe(false);
    },
  );

  it(
    "a machine key's link opens nothing outside the key's scopes",
    {
      meta: {
        harm: 'access',
        catches:
          'A program that may see one folder shares files from any other.',
      },
    },
    () => {
      const scopes = {
        allow: ['/r/docs/**'],
        deny: [],
        explicitAllow: [],
        explicitDeny: [],
      };
      const opens = (urlPath: string) =>
        verifyKey(
          [{ ...machine, scopes }],
          urlPath,
          computePathKey(seed, urlPath),
          undefined,
        ).valid;
      expect(opens(target)).toBe(true);
      expect(opens('/r/private/a.md')).toBe(false);
    },
  );
});
