/**
 * The authorization server's discovery documents (spec 3.19 §6.1, §6.2; Decisions 132, 135): its issuer (the public origin), its RFC 8414 metadata, listing `offline_access` among the scopes so Claude asks for a refresh token, and each resource's RFC 9728 metadata, naming the instance's branding. Each document is checked against the protocol module's schema. Pure.
 *
 * @packageDocumentation
 */

import {
  type Permission,
  PERMISSIONS,
} from '@karmaniverous/jeeves-server-core';

import type { RuntimeConfig } from '../../config/types.js';
import { getPublicOrigin } from '../../util/publicOrigin.js';
import {
  type AuthorizationServerMetadata,
  authorizationServerMetadataSchema,
  type ProtectedResourceMetadata,
  protectedResourceMetadataSchema,
  wellKnownUrl,
} from './protocol/index.js';
import type { Resource } from './resources.js';

/** `offline_access`: accepted, never a permission (spec §4). */
export const OFFLINE_ACCESS = 'offline_access';

/**
 * The `scope` of a token reply (spec §6.4): the grant's level and
 * `offline_access`, which every grant holds, since a refresh token is
 * always issued; the same for the code exchange and every refresh, so the
 * scope a client is told never widens or narrows.
 *
 * @param permission - The grant's level.
 * @returns The `scope`.
 */
export const grantScope = (permission: Permission): string =>
  `${permission} ${OFFLINE_ACCESS}`;

/** Every `scope` value an authorize request may carry. */
export const SCOPES_SUPPORTED: readonly string[] = [
  ...PERMISSIONS,
  OFFLINE_ACCESS,
];

/**
 * The issuer: the public origin (`publicUrl`, an origin with no path when
 * the authorization server is enabled).
 *
 * @param config - Runtime config.
 * @returns It, or undefined without a `publicUrl`.
 */
export function issuerOf(config: RuntimeConfig): string | undefined {
  return (
    getPublicOrigin(
      { publicUrl: config.publicUrl, trustProxyHeaders: false },
      { headers: {} },
    ) ?? undefined
  );
}

/**
 * The authorization-server metadata (RFC 8414).
 *
 * @param issuer - The issuer.
 * @returns The document.
 */
export function authorizationServerMetadata(
  issuer: string,
): AuthorizationServerMetadata {
  return authorizationServerMetadataSchema.parse({
    issuer,
    authorization_endpoint: `${issuer}/oauth2/authorize`,
    token_endpoint: `${issuer}/oauth2/token`,
    revocation_endpoint: `${issuer}/oauth2/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
    scopes_supported: SCOPES_SUPPORTED,
    authorization_response_iss_parameter_supported: true,
    client_id_metadata_document_supported: true,
  });
}

/**
 * A resource's protected-resource metadata (RFC 9728).
 *
 * @param config - Runtime config (branding).
 * @param issuer - The issuer.
 * @param resource - The resource.
 * @returns The document.
 */
export function protectedResourceMetadata(
  config: RuntimeConfig,
  issuer: string,
  resource: Resource,
): ProtectedResourceMetadata {
  return protectedResourceMetadataSchema.parse({
    resource: resource.url,
    authorization_servers: [issuer],
    scopes_supported: resource.permissions,
    bearer_methods_supported: ['header'],
    resource_name: config.branding?.name ?? 'Jeeves Server',
  });
}

/**
 * Where a resource's metadata is served.
 *
 * @param resource - The resource.
 * @returns The URL.
 */
export const resourceMetadataUrl = (resource: Resource): string =>
  wellKnownUrl(resource.url, 'oauth-protected-resource');
