/**
 * `revokeSessions` (`POST /api/revoke-sessions`, Decision 36; next-sessions.md): end every session of the calling insider (`self`), or of every insider (`all`), rotating the matching MCP keys, and sign the calling browser straight back in with a fresh cookie issued after the write. A browser session only (`sessionOnly`); `all` also needs the admin rule (an insider with no scopes, Decision 12) and the instance's host name typed as `confirmHost`. Answers `Cache-Control: no-store`.
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';

import { Forbidden, InvalidRequest } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import {
  SESSION_REQUIRED_ERROR,
  UNSCOPED_INSIDER_REQUIRED_ERROR,
} from '../../api/identityAccess.js';
import { isAdminIdentity } from '../../auth/admin.js';
import {
  COOKIE_NAME,
  sessionCookieHeader,
  verifySessionCookie,
} from '../../auth/session.js';
import { getConfig } from '../../config/index.js';
import { revokeSessions } from '../../services/sessionRevocation.js';
import {
  getPublicOrigin,
  publicOriginConfigError,
} from '../../util/publicOrigin.js';

/** Message of `SERVER_INVALID_REQUEST` when `confirmHost` doesn't match. */
export const CONFIRM_HOST_ERROR =
  "Revoking every insider's sessions needs confirmHost: the host name of this instance's public URL";

/**
 * Refuse `all` unless `confirmHost` is the host name of the public URL
 * (case and surrounding spaces aside).
 *
 * @param request - The request (the public origin, when `publicUrl` is unset
 *   and proxy headers are trusted).
 * @param confirmHost - What the user typed.
 * @throws `SERVER_INVALID_REQUEST` (400) on a mismatch; a plain error (500)
 *   when the instance has no public origin.
 */
function requireConfirmHost(
  request: FastifyRequest,
  confirmHost: string | undefined,
): void {
  const origin = getPublicOrigin(getConfig(), request);
  if (!origin) throw publicOriginConfigError();
  const host = new URL(origin).hostname.toLowerCase();
  if (confirmHost?.trim().toLowerCase() !== host)
    throw new InvalidRequest(CONFIRM_HOST_ERROR);
}

/** The `revokeSessions` handler. */
export const revokeSessionsHandlers: HandlersFor<'revokeSessions'> = {
  revokeSessions: async ({ body }, request) => {
    // `sessionOnly` admits nothing else; checked again, as the cookie is
    // re-issued for this identity.
    const identity = request.access?.identity;
    const { sessionSecret } = getConfig();
    if (identity?.kind !== 'session' || !identity.email || !sessionSecret)
      throw new Forbidden(SESSION_REQUIRED_ERROR);

    const { target, confirmHost } = body;
    if (target === 'all') {
      if (!isAdminIdentity(identity))
        throw new Forbidden(UNSCOPED_INSIDER_REQUIRED_ERROR);
      requireConfirmHost(request, confirmHost);
    }

    // The picture the signed-in browser's cookie carries, kept.
    const cookie = (request.cookies as Record<string, string> | undefined)?.[
      COOKIE_NAME
    ];
    const picture = cookie
      ? verifySessionCookie(cookie, sessionSecret)?.picture
      : undefined;

    const revokedAt = await revokeSessions(target, identity.email);

    // Issued after the write, so `iat` >= the cut-off (second precision).
    return ok(
      { target, revokedAt },
      {
        'cache-control': 'no-store',
        'set-cookie': sessionCookieHeader(
          request,
          identity.email,
          sessionSecret,
          picture,
        ),
      },
    );
  },
};
