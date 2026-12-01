/**
 * Session cookies: the issued-at time (`iat`) and the revocation cut-offs (Decision 36; next-sessions.md), on the cookie and through `resolveSessionAuth`.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';

import type { FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';

import type { RuntimeConfig } from '../config/types.js';
import { INSIDER_EMAIL, makeRuntimeConfig } from '../testing/authFixture.js';
import { resolveSessionAuth } from './resolve.js';
import {
  COOKIE_NAME,
  createSessionCookie,
  issuedBefore,
  sessionIssuedAt,
  verifySessionCookie,
} from './session.js';

const SECRET = 's'.repeat(64);
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 30, 12, 0, 0, 500);
const iso = (ms: number) => new Date(ms).toISOString();

/** A cookie signed as 3.16 wrote it: no `iat`. */
function legacyCookie(email: string, exp: number): string {
  const b64 = Buffer.from(JSON.stringify({ email, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(b64).digest('hex');
  return `${b64}.${sig}`;
}

describe('session cookie iat', () => {
  it('new cookies carry iat in Unix seconds and expire 30 days on', () => {
    const now = Date.now();
    const session = verifySessionCookie(
      createSessionCookie(INSIDER_EMAIL, SECRET, undefined, now),
      SECRET,
    );
    expect(session).toMatchObject({
      email: INSIDER_EMAIL,
      iat: Math.floor(now / 1000),
      exp: now + 30 * DAY_MS,
    });
  });

  it('a cookie without iat counts as issued 30 days before its exp', () => {
    const exp = Date.now() + 10 * DAY_MS;
    const session = verifySessionCookie(
      legacyCookie(INSIDER_EMAIL, exp),
      SECRET,
    );
    expect(session).not.toBeNull();
    expect(sessionIssuedAt(session!)).toBe(
      Math.floor((exp - 30 * DAY_MS) / 1000),
    );
  });

  it('a cookie whose payload is not a session is refused', () => {
    const b64 = Buffer.from(JSON.stringify({ exp: 'never' })).toString(
      'base64url',
    );
    const sig = crypto.createHmac('sha256', SECRET).update(b64).digest('hex');
    expect(verifySessionCookie(`${b64}.${sig}`, SECRET)).toBeNull();
  });
});

describe('issuedBefore', () => {
  const second = Math.floor(NOW / 1000);

  it('is false with no cut-off', () => {
    expect(issuedBefore(0)).toBe(false);
  });

  it('compares at second precision with >=', () => {
    // The cut-off is mid-second: a cookie issued in that second is valid.
    expect(issuedBefore(second, iso(NOW))).toBe(false);
    expect(issuedBefore(second - 1, iso(NOW))).toBe(true);
    expect(issuedBefore(second + 1, iso(NOW))).toBe(false);
  });
});

describe('resolveSessionAuth cut-offs', () => {
  const request = (cookie: string) =>
    ({ cookies: { [COOKIE_NAME]: cookie } }) as unknown as FastifyRequest;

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

  const issued = (ms: number) =>
    request(createSessionCookie(INSIDER_EMAIL, SECRET, undefined, ms));
  const now = Date.now();
  const hourAgo = now - 60 * 60 * 1000;

  it('admits a cookie with no cut-off set', () => {
    expect(resolveSessionAuth(config(), issued(hourAgo)).valid).toBe(true);
  });

  it('refuses a cookie issued before the server-wide cut-off', () => {
    const cfg = config(iso(now));
    expect(resolveSessionAuth(cfg, issued(hourAgo)).valid).toBe(false);
    expect(resolveSessionAuth(cfg, issued(now)).valid).toBe(true);
  });

  it("refuses a cookie issued before the insider's own cut-off", () => {
    const cfg = config(undefined, iso(now));
    expect(resolveSessionAuth(cfg, issued(hourAgo)).valid).toBe(false);
    expect(resolveSessionAuth(cfg, issued(now)).valid).toBe(true);
  });

  it('needs both cut-offs to pass', () => {
    const earlier = iso(now - 2 * 60 * 60 * 1000);
    expect(
      resolveSessionAuth(config(earlier, iso(now)), issued(hourAgo)).valid,
    ).toBe(false);
    expect(
      resolveSessionAuth(config(iso(now), earlier), issued(hourAgo)).valid,
    ).toBe(false);
    expect(
      resolveSessionAuth(config(earlier, earlier), issued(hourAgo)).valid,
    ).toBe(true);
  });

  it('dates a cookie without iat at exp - 30 days against the cut-offs', () => {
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
  });
});
