import { describe, expect, it, vi } from 'vitest';

import {
  decryptToken,
  encryptToken,
  signToken,
  verifyToken,
} from './magicToken.js';

describe('signToken / verifyToken', () => {
  const secret = 'test-session-secret-256-bit-key!!';

  it(
    'rejects a token signed with a different secret',
    {
      meta: {
        harm: 'access',
        catches: 'A sign-in link that someone made up signs them in.',
      },
    },
    () => {
      const token = signToken({ email: 'user@example.com' }, secret);
      const payload = verifyToken(token, 'wrong-secret-that-is-different');

      expect(payload).toBeNull();
    },
  );

  it(
    'rejects a token with tampered payload',
    {
      meta: {
        harm: 'access',
        catches: "A sign-in link can be changed to another person's address.",
      },
    },
    () => {
      const token = signToken({ email: 'user@example.com' }, secret);
      const [, sig] = token.split('.');
      // Replace payload with a different one
      const tamperedPayload = Buffer.from(
        JSON.stringify({
          email: 'attacker@evil.com',
          exp: Date.now() + 999999,
        }),
      ).toString('base64url');

      expect(verifyToken(`${tamperedPayload}.${sig}`, secret)).toBeNull();
    },
  );

  it(
    'rejects an expired token',
    {
      meta: {
        harm: 'access',
        catches: 'A sign-in link works after it has expired.',
      },
    },
    () => {
      // Sign a token, then fake the clock forward past TTL
      const token = signToken({ email: 'user@example.com' }, secret);
      vi.useFakeTimers();
      vi.setSystemTime(Date.now() + 11 * 60 * 1000); // 11 minutes ahead

      expect(verifyToken(token, secret)).toBeNull();
      vi.useRealTimers();
    },
  );
});

describe('encryptToken / decryptToken', () => {
  const otp = 'a3k7m9p2';
  const tokenPayload =
    'eyJlbWFpbCI6InVzZXJAZXhhbXBsZS5jb20iLCJleHAiOjk5OTk5OTk5OX0.test-sig';

  it(
    'returns null when decrypting with the wrong OTP',
    {
      meta: {
        harm: 'access',
        catches: 'The page opens a sign-in link without the right code.',
      },
    },
    () => {
      const encrypted = encryptToken(tokenPayload, otp);
      expect(decryptToken(encrypted, 'wrongotp')).toBeNull();
    },
  );
});
