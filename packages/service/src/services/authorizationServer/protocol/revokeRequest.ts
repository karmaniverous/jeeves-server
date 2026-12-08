/**
 * `parseRevokeRequest`: validate an `/oauth2/revoke` form body (RFC 7009) into a typed request, or an RFC 6749 error.
 *
 * Pure. `token` is required; `token_type_hint` is kept only when it is one of
 * RFC 7009's two values, since the server may ignore any other (§2.1).
 * Whether the token belongs to `client_id` is the caller's check
 * (Decision 156).
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { oauthError, readParams, repeatedParam } from './requestParams.js';
import type { OAuthErrorBody } from './schemas.js';

/** A valid revocation request. */
export const revokeRequestSchema = z.object({
  token: z.string().min(1),
  tokenTypeHint: z.enum(['access_token', 'refresh_token']).optional(),
  clientId: z.string().min(1).optional(),
});

/** A valid revocation request. */
export type RevokeRequest = z.infer<typeof revokeRequestSchema>;

/** The result of {@link parseRevokeRequest}. */
export type RevokeParseResult =
  { ok: true; request: RevokeRequest } | { ok: false; error: OAuthErrorBody };

/**
 * Validate a revocation request's form body.
 *
 * @param body - `request.body` as Fastify parsed the form.
 * @returns The request, or the RFC 6749 error to answer with.
 */
export function parseRevokeRequest(body: unknown): RevokeParseResult {
  const params = readParams(body);
  if (!params)
    return {
      ok: false,
      error: oauthError('invalid_request', 'the body is malformed'),
    };
  if (params.repeated.length > 0)
    return {
      ok: false,
      error: oauthError('invalid_request', repeatedParam(params.repeated[0])),
    };
  const token = params.values.get('token');
  if (token === undefined)
    return {
      ok: false,
      error: oauthError('invalid_request', 'token is missing'),
    };
  const hint = revokeRequestSchema.shape.tokenTypeHint.safeParse(
    params.values.get('token_type_hint'),
  );
  return {
    ok: true,
    request: {
      token,
      tokenTypeHint: hint.success ? hint.data : undefined,
      clientId: params.values.get('client_id'),
    },
  };
}
