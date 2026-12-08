/**
 * The bearer challenge a 401 carries while the authorization server is active (spec 3.19 §6.3; Decisions 153, 157): `WWW-Authenticate: Bearer resource_metadata="<the resource's metadata URL>"`, with `error="invalid_token"` when a token was sent. It goes out through core's trust rule (a `defineError` error keeps its `WWW-Authenticate` header). With the authorization server off, a 401 carries none, as before. Reads the running authorization server.
 *
 * @packageDocumentation
 */

import type { ResourceId } from '@karmaniverous/jeeves-server-core';

import { Unauthorized } from '../../api/errors.js';
import type { RuntimeConfig } from '../../config/types.js';
import { resourceMetadataUrl } from './metadata.js';
import { bearerChallenge } from './protocol/index.js';
import { resourcesOf } from './resources.js';
import { activeAuthorizationServer } from './runtime.js';

/**
 * The `WWW-Authenticate` header of a 401 from a resource.
 *
 * @param config - Runtime config.
 * @param resource - The resource refused.
 * @param tokenSent - Whether the request carried a bearer token.
 * @returns The header, or undefined while the authorization server is off.
 */
export function challengeHeaders(
  config: RuntimeConfig,
  resource: ResourceId,
  tokenSent: boolean,
): { 'www-authenticate': string } | undefined {
  if (!activeAuthorizationServer(config)) return undefined;
  const found = new Map(resourcesOf(config).map((r) => [r.id, r])).get(
    resource,
  );
  if (!found) return undefined;
  return {
    'www-authenticate': bearerChallenge({
      resourceMetadata: resourceMetadataUrl(found),
      ...(tokenSent ? { error: 'invalid_token' as const } : {}),
    }),
  };
}

/**
 * A `SERVER_UNAUTHORIZED` (401) error for a resource, carrying the bearer
 * challenge while the authorization server is active.
 *
 * @param config - Runtime config.
 * @param resource - The resource refused.
 * @param tokenSent - Whether the request carried a bearer token.
 * @param message - The error's message.
 * @returns The error, to throw.
 */
export function unauthorizedFor(
  config: RuntimeConfig,
  resource: ResourceId,
  tokenSent: boolean,
  message: string,
): Error {
  const headers = challengeHeaders(config, resource, tokenSent);
  const error = new Unauthorized(message);
  return headers ? Object.assign(error, { headers }) : error;
}
