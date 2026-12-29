import crypto from 'node:crypto';

import type { FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';

import type { RuntimeConfig } from '../config/types.js';
import { INSIDER_EMAIL, makeRuntimeConfig } from '../testing/authFixture.js';
import { resolveSessionAuth } from './resolve.js';
import {
  COOKIE_NAME,
  createSessionCookie,
  verifySessionCookie,
} from './session.js';

const SECRET = 's'.repeat(64);
const DAY_MS = 24 * 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();

/** A cookie signed as 3.16 wrote it: no `iat`. */
function legacyCookie(email: string, exp: number): string {
  const b64 = Buffer.from(JSON.stringify({ email, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(b64).digest('hex');
  return `${b64}.${sig}`;
}

describe('session cookie iat', () => {
  it(
    'a cookie whose payload is not a session is refused',
    {
      meta: {
        harm: 'access',
        catches: 'A cookie that was not made for a session counts as one.',
      },
    },
    () => {
      const b64 = Buffer.from(JSON.stringify({ exp: 'never' })).toString(
        'base64url',
      );
      const sig = crypto.createHmac('sha256', SECRET).update(b64).digest('hex');
      expect(verifySessionCookie(`${b64}.${sig}`, SECRET)).toBeNull();
    },
  );

  it.each([
    [
      'signed by someone else',
      () => createSessionCookie(INSIDER_EMAIL, 'x'.repeat(64)),
    ],
    ['past its end', () => legacyCookie(INSIDER_EMAIL, Date.now() - 1)],
  ])(
    'a cookie %s is refused',
    {
      meta: {
        harm: 'access',
        catches:
          'Anyone can write a cookie that names an insider, or a copied cookie works for ever.',
      },
    },
    (_name, cookie) => {
      expect(verifySessionCookie(cookie(), SECRET)).toBeNull();
    },
  );
});

describe('resolveSessionAuth cut-offs', () => {
  const request = (cookie: string) => {
    const fake: object = { cookies: { [COOKIE_NAME]: cookie } };
    return fake as FastifyRequest;
  };

  const config = (serverWide?: string, insider?: string): RuntimeConfig => {
    const base = makeRuntimeConfig({
      overrides: { sessionSecret: SECRET },
    });
    return {
      ...base,
      ...(serverWide ? { sessionsValidFrom: serverWide } : {}),
      resolvedInsiders: base.resolvedInsiders.map((i) => ({
        ...i,
        ...(insider ? { sessionsValidFrom: insider } : {}),
      })),
    };
  };

  const now = Date.now();

  it(
    'dates a cookie without iat at exp - 30 days against the cut-offs',
    {
      meta: {
        harm: 'access',
        catches:
          'A cookie from an older version, which has no date, survives the revocation.',
      },
    },
    () => {
      // Issued (by that rule) 5 days ago: before a 1-day-old cut-off, after a
      // 10-day-old one.
      const cookie = request(legacyCookie(INSIDER_EMAIL, now + 25 * DAY_MS));
      expect(resolveSessionAuth(config(iso(now - DAY_MS)), cookie).valid).toBe(
        false,
      );
      expect(
        resolveSessionAuth(config(undefined, iso(now - DAY_MS)), cookie).valid,
      ).toBe(false);
      expect(
        resolveSessionAuth(config(iso(now - 10 * DAY_MS)), cookie).valid,
      ).toBe(true);
    },
  );
});
