/**
 * Cookie-based sessions for insiders, and the revocation cut-offs they are checked against (Decision 36; next-sessions.md).
 *
 * Session cookie = base64url(payload) + "." + HMAC(sessionSecret, base64part).
 * No server-side session store: config holds all insider state. From 3.17 a
 * cookie carries its issued-at time (`iat`, Unix seconds); one issued before
 * the server-wide `auth.sessionsValidFrom` or the insider's own
 * `sessionsValidFrom` is refused.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';

import type { SerializeOptions } from '@fastify/cookie';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { getConfig } from '../config/index.js';
import { isSecureOrigin } from '../util/publicOrigin.js';

const COOKIE_NAME = 'jeeves_session';
/** A session's lifetime, seconds (also the cookie's `maxAge`). */
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days
const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_SECONDS * 1000;

/** What a session cookie carries. */
const sessionPayloadSchema = z.object({
  /** The insider's email. */
  email: z.string(),
  /** Google profile picture, when signed in with Google. */
  picture: z.string().optional(),
  /** Expiry, Unix milliseconds. */
  exp: z.number(),
  /** Issued at, Unix seconds; absent on cookies from before 3.17. */
  iat: z.number().int().optional(),
});

/** A verified session cookie's payload. */
export type SessionPayload = z.infer<typeof sessionPayloadSchema>;

/** Unix seconds of a time in milliseconds. */
const toSeconds = (ms: number): number => Math.floor(ms / 1000);

/**
 * Create a signed session cookie value, issued now.
 *
 * @param email - The insider.
 * @param sessionSecret - The HMAC secret.
 * @param picture - Google profile picture, if any.
 * @param now - The issue time, Unix ms (tests).
 * @returns The cookie value.
 */
export function createSessionCookie(
  email: string,
  sessionSecret: string,
  picture?: string,
  now = Date.now(),
): string {
  const payload: SessionPayload = {
    email,
    ...(picture ? { picture } : {}),
    exp: now + SESSION_MAX_AGE_MS,
    iat: toSeconds(now),
  };
  const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', sessionSecret)
    .update(b64)
    .digest('hex');
  return `${b64}.${sig}`;
}

/**
 * Verify and decode a session cookie. Returns null if invalid/expired.
 * Revocation cut-offs are not checked here ({@link issuedBefore}).
 */
export function verifySessionCookie(
  cookieValue: string,
  sessionSecret: string,
): SessionPayload | null {
  const dotIdx = cookieValue.lastIndexOf('.');
  if (dotIdx < 0) return null;

  const b64 = cookieValue.slice(0, dotIdx);
  const sig = cookieValue.slice(dotIdx + 1);

  const expectedSig = crypto
    .createHmac('sha256', sessionSecret)
    .update(b64)
    .digest('hex');

  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
      return null;
    }
  } catch {
    return null;
  }

  try {
    const parsed = sessionPayloadSchema.safeParse(
      JSON.parse(Buffer.from(b64, 'base64url').toString()),
    );
    if (!parsed.success || parsed.data.exp < Date.now()) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

/**
 * The Google picture of the request's session cookie, verified.
 *
 * @param request - The request.
 * @param sessionSecret - The HMAC secret (none: no session).
 * @returns The picture, if the session carries one.
 */
export function sessionPicture(
  request: FastifyRequest,
  sessionSecret: string | null,
): string | undefined {
  const cookie = (request.cookies as Record<string, string> | undefined)?.[
    COOKIE_NAME
  ];
  return cookie && sessionSecret
    ? verifySessionCookie(cookie, sessionSecret)?.picture
    : undefined;
}

/**
 * When a session was issued, Unix seconds: its `iat`, or for a cookie from
 * before 3.17 (no `iat`) 30 days before its `exp`.
 *
 * @param session - A verified session.
 * @returns The issue time.
 */
export const sessionIssuedAt = (session: SessionPayload): number =>
  session.iat ?? toSeconds(session.exp - SESSION_MAX_AGE_MS);

/**
 * Whether a session issued at `iat` falls before a revocation cut-off,
 * compared at second precision: a cookie issued in the cut-off's second
 * is valid, so the fresh cookie of the browser that revoked stays valid.
 *
 * @param iat - Issue time, Unix seconds ({@link sessionIssuedAt}).
 * @param validFrom - The cut-off (ISO time), if one is set.
 * @returns True when the session is revoked by it.
 */
export const issuedBefore = (iat: number, validFrom?: string): boolean =>
  validFrom !== undefined && iat < toSeconds(Date.parse(validFrom));

/** The session cookie's attributes for a request. */
function sessionCookieOptions(request: FastifyRequest): SerializeOptions {
  return {
    path: '/',
    httpOnly: true,
    // Follows the public origin scheme (publicUrl; headers only if trusted).
    secure: isSecureOrigin(getConfig(), request),
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

/**
 * Set the standard insider session cookie on a reply.
 */
export function setSessionCookie(
  reply: FastifyReply,
  request: FastifyRequest,
  email: string,
  sessionSecret: string,
  picture?: string,
): void {
  const cookieValue = createSessionCookie(email, sessionSecret, picture);
  void reply.setCookie(COOKIE_NAME, cookieValue, sessionCookieOptions(request));
}

/**
 * A `Set-Cookie` header value with a session issued now, for catalog
 * handlers, which return headers rather than touching the reply.
 *
 * @param request - The request (cookie attributes follow its origin).
 * @param email - The insider.
 * @param sessionSecret - The HMAC secret.
 * @param picture - Google profile picture, if any.
 * @returns The header value.
 */
export function sessionCookieHeader(
  request: FastifyRequest,
  email: string,
  sessionSecret: string,
  picture?: string,
): string {
  return request.server.serializeCookie(
    COOKIE_NAME,
    createSessionCookie(email, sessionSecret, picture),
    sessionCookieOptions(request),
  );
}

export { COOKIE_NAME };
