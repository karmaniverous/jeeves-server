import type * as crypto from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import { verifyPkceS256 } from './pkce.js';

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof crypto>();
  return { ...actual, timingSafeEqual: vi.fn(actual.timingSafeEqual) };
});

/** RFC 7636 Appendix B. */
const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

describe('verifyPkceS256', () => {
  it.each([
    ['another verifier', `${verifier.slice(0, -1)}Y`, challenge],
    ['another challenge', verifier, `${challenge.slice(0, -1)}N`],
    ['the challenge as verifier (plain)', challenge, challenge],
    ['a short verifier', verifier.slice(0, 42), challenge],
    ['a long verifier', 'a'.repeat(129), challenge],
    ['a verifier with a space', `${verifier.slice(0, -1)} `, challenge],
    ['a short challenge', verifier, challenge.slice(0, 42)],
    ['a padded challenge', verifier, `${challenge}=`],
    [
      'a base64 (not base64url) challenge',
      verifier,
      challenge.replace('-', '+'),
    ],
  ])(
    'refuses %s',
    {
      meta: {
        harm: 'access',
        catches:
          'A stolen code can be exchanged without the secret that goes with it.',
      },
    },
    (_name, v, c) => {
      expect(verifyPkceS256(v, c)).toBe(false);
    },
  );
});
