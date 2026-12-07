import * as crypto from 'node:crypto';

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
  it('accepts the RFC 7636 example', () => {
    expect(verifyPkceS256(verifier, challenge)).toBe(true);
  });

  it('compares in constant time', () => {
    vi.mocked(crypto.timingSafeEqual).mockClear();
    verifyPkceS256(verifier, challenge);
    expect(crypto.timingSafeEqual).toHaveBeenCalledOnce();
  });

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
  ])('refuses %s', (_name, v, c) => {
    expect(verifyPkceS256(v, c)).toBe(false);
  });

  it.each([
    ['42 characters', 'a'.repeat(42)],
    ['129 characters', 'a'.repeat(129)],
    ['a character outside the unreserved set', `${'a'.repeat(42)}+`],
  ])('refuses a verifier of %s even with its own challenge', (_name, v) => {
    const c = crypto.createHash('sha256').update(v).digest('base64url');
    expect(verifyPkceS256(v, c)).toBe(false);
  });

  it('accepts verifiers of 43 and 128 characters', () => {
    for (const v of ['a'.repeat(43), '~'.repeat(128)]) {
      const c = crypto.createHash('sha256').update(v).digest('base64url');
      expect(verifyPkceS256(v, c)).toBe(true);
    }
  });
});
