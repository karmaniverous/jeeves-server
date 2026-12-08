/**
 * The OAuth documents of jeeves-server's protocol profile, as Zod schemas built on `@modelcontextprotocol/core`'s and narrowed to the profile (spec §4, §6, §10).
 *
 * Pure: no I/O. Authorization-server metadata (RFC 8414), protected-resource
 * metadata (RFC 9728), CIMD client metadata, the token reply and the error
 * reply (RFC 6749). Core's client-metadata schema strips `client_id`, which a
 * Client ID Metadata Document must carry, so `clientMetadataSchema` keeps it;
 * `fetchClientMetadata` checks that it equals the URL fetched.
 *
 * @packageDocumentation
 */

import {
  OAuthClientMetadataSchema,
  OAuthErrorResponseSchema,
  OAuthMetadataSchema,
  OAuthProtectedResourceMetadataSchema,
  OAuthTokensSchema,
} from '@modelcontextprotocol/core';
import { z } from 'zod';

/** An absolute `https` URL. */
const httpsUrl = z.url({ protocol: /^https$/ });

/** A list holding exactly one profile value, as the metadata advertises it. */
const only = <T extends string>(value: T) => z.tuple([z.literal(value)]);

/** RFC 8414 authorization-server metadata, as this profile publishes it (§6.1). */
export const authorizationServerMetadataSchema = OAuthMetadataSchema.extend({
  issuer: httpsUrl,
  authorization_endpoint: httpsUrl,
  token_endpoint: httpsUrl,
  revocation_endpoint: httpsUrl,
  registration_endpoint: httpsUrl.optional(),
  response_types_supported: only('code'),
  grant_types_supported: z.tuple([
    z.literal('authorization_code'),
    z.literal('refresh_token'),
  ]),
  code_challenge_methods_supported: only('S256'),
  token_endpoint_auth_methods_supported: only('none'),
  revocation_endpoint_auth_methods_supported: only('none'),
  scopes_supported: z.array(z.string().min(1)).min(1),
  authorization_response_iss_parameter_supported: z.literal(true),
  client_id_metadata_document_supported: z.literal(true),
});

/** RFC 8414 authorization-server metadata. */
export type AuthorizationServerMetadata = z.infer<
  typeof authorizationServerMetadataSchema
>;

/** RFC 9728 protected-resource metadata, as this profile publishes it (§6.2). */
export const protectedResourceMetadataSchema =
  OAuthProtectedResourceMetadataSchema.extend({
    resource: httpsUrl,
    authorization_servers: z.array(httpsUrl).min(1),
    scopes_supported: z.array(z.string().min(1)).min(1),
    bearer_methods_supported: only('header'),
    resource_name: z.string().min(1).optional(),
  });

/** RFC 9728 protected-resource metadata. */
export type ProtectedResourceMetadata = z.infer<
  typeof protectedResourceMetadataSchema
>;

/**
 * Whether a document's token-endpoint method makes it a public client: no
 * method, `none`, or another method beside a non-standard
 * `token_endpoint_auth_methods_supported` array that lists `none`
 * (ChatGPT's document, Decision 161). Read from the raw document, since
 * core's schema drops that field.
 *
 * @param document - The raw document.
 * @returns Whether the client may be treated as public.
 */
function isPublicClientDocument(document: Record<string, unknown>): boolean {
  const method = document.token_endpoint_auth_method;
  if (method === undefined || method === 'none') return true;
  const supported = document.token_endpoint_auth_methods_supported;
  return Array.isArray(supported) && supported.includes('none');
}

/**
 * A Client ID Metadata Document: RFC 7591 client metadata plus the
 * `client_id` that core's schema strips. Public clients only (§4): a
 * document naming another token-endpoint method is refused unless it also
 * lists `none` among `token_endpoint_auth_methods_supported` (Decision
 * 161), and then its method is recorded as `none`, since the token endpoint
 * authenticates no client.
 */
export const clientMetadataSchema = z
  .looseObject({})
  .refine(isPublicClientDocument, {
    error:
      'token_endpoint_auth_method must be none, or token_endpoint_auth_methods_supported must list none',
    path: ['token_endpoint_auth_method'],
  })
  .pipe(
    OAuthClientMetadataSchema.extend({
      client_id: httpsUrl,
      redirect_uris: OAuthClientMetadataSchema.shape.redirect_uris.min(1),
      token_endpoint_auth_method: z
        .string()
        .transform(() => 'none' as const)
        .optional(),
    }),
  );

/** A Client ID Metadata Document. */
export type ClientMetadata = z.output<typeof clientMetadataSchema>;

/** The token reply (§6.4): always a refresh token and the granted `scope`. */
export const tokenResponseSchema = OAuthTokensSchema.omit({
  id_token: true,
  issuer: true,
}).extend({
  access_token: z.string().min(1),
  token_type: z.literal('Bearer'),
  expires_in: z.number().int().positive(),
  refresh_token: z.string().min(1),
  scope: z.string().min(1),
});

/** The token reply. */
export type TokenResponse = z.infer<typeof tokenResponseSchema>;

/**
 * The error codes the authorization endpoints answer with: RFC 6749's and
 * RFC 8707's `invalid_target`. A protected resource's RFC 6750 codes go in
 * its bearer challenge instead (`bearerChallenge`).
 */
export const oauthErrorCodeSchema = z.enum([
  'invalid_request',
  'invalid_client',
  'invalid_grant',
  'unauthorized_client',
  'unsupported_grant_type',
  'unsupported_response_type',
  'invalid_scope',
  'invalid_target',
  'access_denied',
  'server_error',
  'temporarily_unavailable',
]);

/** An error code of this profile. */
export type OAuthErrorCode = z.infer<typeof oauthErrorCodeSchema>;

/**
 * RFC 6749 §5.2 and RFC 6750 §3 text: printable ASCII without `"` and `\`,
 * so it can go in a quoted header value or a redirect unescaped.
 */
export const OAUTH_TEXT = /^[\x20-\x21\x23-\x5B\x5D-\x7E]+$/;

const errorDescription = z
  .string()
  .regex(OAUTH_TEXT, 'error_description characters');

/** An RFC 6749 error body (`{ error, error_description? }`). */
export const oauthErrorSchema = OAuthErrorResponseSchema.extend({
  error: oauthErrorCodeSchema,
  error_description: errorDescription.optional(),
}).strict();

/** An RFC 6749 error body. */
export type OAuthErrorBody = z.infer<typeof oauthErrorSchema>;
