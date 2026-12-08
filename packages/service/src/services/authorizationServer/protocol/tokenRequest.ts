/**
 * `parseTokenRequest`: validate an `/oauth2/token` form body into a typed authorization-code or refresh request, or an RFC 6749 error.
 *
 * Pure. Missing or repeated parameters are `invalid_request`, an unknown
 * `grant_type` is `unsupported_grant_type`, and a malformed `resource` is
 * `invalid_target`. A refresh's `scope` is not read: a grant's permissions
 * change only by connecting again (Decision 141). Whether the body was
 * form-encoded is the route's check.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import {
  isOAuthError,
  oauthError,
  parseResource,
  readParams,
  repeatedParam,
} from './requestParams.js';
import type { OAuthErrorBody } from './schemas.js';

/** A valid token request. */
export const tokenRequestSchema = z.discriminatedUnion('grantType', [
  z.object({
    grantType: z.literal('authorization_code'),
    code: z.string().min(1),
    redirectUri: z.string().min(1),
    clientId: z.string().min(1),
    codeVerifier: z.string().min(1),
    resource: z.string().optional(),
  }),
  z.object({
    grantType: z.literal('refresh_token'),
    refreshToken: z.string().min(1),
    clientId: z.string().min(1),
    resource: z.string().optional(),
  }),
]);

/** A valid token request. */
export type TokenRequest = z.infer<typeof tokenRequestSchema>;

/** The result of {@link parseTokenRequest}. */
export type TokenParseResult =
  { ok: true; request: TokenRequest } | { ok: false; error: OAuthErrorBody };

/** The parameters each grant type requires. */
const REQUIRED = {
  authorization_code: ['code', 'redirect_uri', 'client_id', 'code_verifier'],
  refresh_token: ['refresh_token', 'client_id'],
} as const;

/**
 * Validate a token request's form body.
 *
 * @param body - `request.body` as Fastify parsed the form.
 * @returns The request, or the RFC 6749 error to answer with.
 */
export function parseTokenRequest(body: unknown): TokenParseResult {
  const fail = (error: OAuthErrorBody): TokenParseResult => ({
    ok: false,
    error,
  });
  const params = readParams(body);
  if (!params)
    return fail(oauthError('invalid_request', 'the body is malformed'));
  const repeated = params.repeated.find((name) => name !== 'resource');
  if (repeated !== undefined)
    return fail(oauthError('invalid_request', repeatedParam(repeated)));

  const grantType = params.values.get('grant_type');
  if (grantType === undefined)
    return fail(oauthError('invalid_request', 'grant_type is missing'));
  if (grantType !== 'authorization_code' && grantType !== 'refresh_token')
    return fail(
      oauthError('unsupported_grant_type', 'grant_type is not supported'),
    );
  const missing = REQUIRED[grantType].find((n) => !params.values.has(n));
  if (missing !== undefined)
    return fail(oauthError('invalid_request', `${missing} is missing`));

  const resource = parseResource(params);
  if (isOAuthError(resource)) return fail(resource);

  const value = (name: string) => params.values.get(name)!;
  return {
    ok: true,
    request:
      grantType === 'authorization_code'
        ? {
            grantType,
            code: value('code'),
            redirectUri: value('redirect_uri'),
            clientId: value('client_id'),
            codeVerifier: value('code_verifier'),
            resource,
          }
        : {
            grantType,
            refreshToken: value('refresh_token'),
            clientId: value('client_id'),
            resource,
          },
  };
}
