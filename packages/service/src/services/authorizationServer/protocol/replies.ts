/**
 * `oauthErrorReply` and `tokenReply`: send RFC 6749 bodies from the token and revoke endpoints, with `Cache-Control: no-store` and the right status.
 *
 * Sends a Fastify reply. Each body is checked against its schema first, so a
 * malformed reply is a bug caught in the caller's tests, never sent. Errors
 * are 400, except `server_error` (500) and `temporarily_unavailable` (503);
 * `invalid_client` is 400 too, as public clients send no `Authorization`
 * header (RFC 6749 §5.2, Decision 155).
 *
 * @packageDocumentation
 */

import type { FastifyReply } from 'fastify';

import {
  type OAuthErrorBody,
  type OAuthErrorCode,
  oauthErrorSchema,
  type TokenResponse,
  tokenResponseSchema,
} from './schemas.js';

/**
 * The HTTP status of an error code.
 *
 * @param code - The error code.
 * @returns The status.
 */
export function oauthErrorStatus(code: OAuthErrorCode): number {
  if (code === 'server_error') return 500;
  if (code === 'temporarily_unavailable') return 503;
  return 400;
}

/**
 * Mark a reply as never cached (RFC 6749 §5.1).
 *
 * @param reply - The reply.
 * @returns The reply.
 */
function noStore(reply: FastifyReply): FastifyReply {
  return reply
    .header('cache-control', 'no-store')
    .header('pragma', 'no-cache')
    .type('application/json; charset=utf-8');
}

/**
 * Send an RFC 6749 error body.
 *
 * @param reply - The reply.
 * @param error - The error body.
 * @returns The sent reply.
 * @throws ZodError when the body isn't a valid error body.
 */
export function oauthErrorReply(
  reply: FastifyReply,
  error: OAuthErrorBody,
): FastifyReply {
  const body = oauthErrorSchema.parse(error);
  return noStore(reply).code(oauthErrorStatus(body.error)).send(body);
}

/**
 * Send a token reply (spec §6.4).
 *
 * @param reply - The reply.
 * @param body - The token reply.
 * @returns The sent reply.
 * @throws ZodError when the body isn't a valid token reply.
 */
export function tokenReply(
  reply: FastifyReply,
  body: TokenResponse,
): FastifyReply {
  return noStore(reply).code(200).send(tokenResponseSchema.parse(body));
}
