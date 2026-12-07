/**
 * `parseAuthorizeRequest`: validate an `/oauth2/authorize` query into a typed request, or an error that says whether it may go back to the client's `redirect_uri`.
 *
 * Pure. A `client_id` or `redirect_uri` that is missing, repeated or not a URL
 * can't be trusted as a destination, so its error is never redirectable
 * (spec §5.1 point 2, §6.5). Every later error is redirectable once the caller
 * has checked the client and the redirect URI. Which scopes exist and which
 * resources are known are the caller's decisions.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { PKCE_S256_CHALLENGE } from './pkce.js';
import {
  isOAuthError,
  oauthError,
  parseResource,
  parseScope,
  readParams,
  repeatedParam,
} from './requestParams.js';
import type { OAuthErrorBody } from './schemas.js';

/** A valid authorize request (authorization code with PKCE S256). */
export const authorizeRequestSchema = z.object({
  responseType: z.literal('code'),
  clientId: z.string().min(1),
  redirectUri: z.string().min(1),
  state: z.string().optional(),
  codeChallenge: z.string().regex(PKCE_S256_CHALLENGE),
  codeChallengeMethod: z.literal('S256'),
  /** The `scope` tokens, distinct, in the order sent (empty when omitted). */
  scopes: z.array(z.string()),
  /** The RFC 8707 `resource`, when sent. */
  resource: z.string().optional(),
});

/** A valid authorize request. */
export type AuthorizeRequest = z.infer<typeof authorizeRequestSchema>;

/** The result of {@link parseAuthorizeRequest}. */
export type AuthorizeParseResult =
  | { ok: true; request: AuthorizeRequest }
  /** Show an error page; never redirect. */
  | { ok: false; redirectable: false; error: OAuthErrorBody }
  /** Redirect with the error once `clientId` and `redirectUri` are validated. */
  | {
      ok: false;
      redirectable: true;
      clientId: string;
      redirectUri: string;
      state?: string;
      error: OAuthErrorBody;
    };

/** Options of {@link parseAuthorizeRequest}. */
export interface AuthorizeParseOptions {
  /** When given, a `scope` token outside these is `invalid_scope`. */
  scopesSupported?: readonly string[];
}

/**
 * Validate an authorize request's query.
 *
 * @param query - `request.query` as Fastify parsed it.
 * @param options - The supported scopes.
 * @returns The request, or an error and whether it may be redirected.
 */
export function parseAuthorizeRequest(
  query: unknown,
  options: AuthorizeParseOptions = {},
): AuthorizeParseResult {
  const params = readParams(query);
  const fatal = (description: string): AuthorizeParseResult => ({
    ok: false,
    redirectable: false,
    error: oauthError('invalid_request', description),
  });
  if (!params) return fatal('the query is malformed');
  for (const name of ['client_id', 'redirect_uri'] as const) {
    if (params.repeated.includes(name)) return fatal(`${name} is repeated`);
    if (!params.values.has(name)) return fatal(`${name} is missing`);
  }
  const clientId = params.values.get('client_id')!;
  const redirectUri = params.values.get('redirect_uri')!;
  if (!URL.canParse(redirectUri)) return fatal('redirect_uri is not a URL');

  const stateRepeated = params.repeated.includes('state');
  const back = (error: OAuthErrorBody): AuthorizeParseResult => ({
    ok: false,
    redirectable: true,
    clientId,
    redirectUri,
    ...(stateRepeated ? {} : { state: params.values.get('state') }),
    error,
  });
  const invalid = (description: string) =>
    back(oauthError('invalid_request', description));

  const repeated = params.repeated.find((name) => name !== 'resource');
  if (repeated !== undefined) return invalid(repeatedParam(repeated));

  const responseType = params.values.get('response_type');
  if (responseType === undefined) return invalid('response_type is missing');
  if (responseType !== 'code')
    return back(
      oauthError('unsupported_response_type', 'response_type must be code'),
    );

  const codeChallenge = params.values.get('code_challenge');
  if (codeChallenge === undefined) return invalid('code_challenge is missing');
  if (params.values.get('code_challenge_method') !== 'S256')
    return invalid('code_challenge_method must be S256');
  if (!PKCE_S256_CHALLENGE.test(codeChallenge))
    return invalid('code_challenge is malformed');

  const scopes = parseScope(
    params.values.get('scope'),
    options.scopesSupported,
  );
  if (isOAuthError(scopes)) return back(scopes);
  const resource = parseResource(params);
  if (isOAuthError(resource)) return back(resource);

  return {
    ok: true,
    request: {
      responseType: 'code',
      clientId,
      redirectUri,
      state: params.values.get('state'),
      codeChallenge,
      codeChallengeMethod: 'S256',
      scopes,
      resource,
    },
  };
}
