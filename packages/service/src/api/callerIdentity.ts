/**
 * Who a request to a catalog entry says is calling, before any access check: the identity of its bearer token, of its session, URL key or, on a download, `X-Jeeves-Event-Key` header (Decision 231), or the issuer of the link it carries. Used by the access hook alone.
 *
 * @packageDocumentation
 */

import {
  getUrlKey,
  type ServerEntryName,
} from '@karmaniverous/jeeves-server-core';
import type { FastifyRequest } from 'fastify';

import { mcpKeyIdentityOf, resolveBearerIdentity } from '../auth/bearer.js';
import {
  type Identity,
  resolveIdentity,
  resolveMachineBearer,
} from '../auth/credentials.js';
import { EVENT_KEY_HEADER, eventInsiderFor } from '../auth/eventInsider.js';
import { resolveExportLinkIdentity } from '../auth/exportLinks.js';
import type { AuthQuery } from '../auth/resolve.js';
import { resolveToolsLinkIdentity } from '../auth/toolsLinks.js';
import { resolveUploadLinkIdentity } from '../auth/uploadLinks.js';
import type { RuntimeConfig } from '../config/types.js';
import type { RouteAccess } from './routeAccess.js';

/**
 * The identity a bearer token is for on an entry: any resource's on a public
 * entry, and a machine key's too on the jeeves-tools download.
 *
 * @param config - Runtime config.
 * @param token - The bearer token.
 * @param access - The entry's access.
 * @returns The identity, or undefined.
 */
export const identityOfBearer = (
  config: RuntimeConfig,
  token: string,
  access: RouteAccess,
): Identity | undefined =>
  resolveBearerIdentity(
    config,
    token,
    access.class === 'public' ? 'any' : access.resource,
  ) ?? (access.tools ? resolveMachineBearer(config, token) : undefined);

/**
 * The identity of a request without a bearer header: its session or insider
 * key, else, on a download with no key in its URL, the insider whose MCP key
 * `X-Jeeves-Event-Key` carries (Decision 231). A cloud environment adds that
 * header to every request to the instance, so a link's own key goes first.
 *
 * @throws `SERVER_UNAUTHORIZED` (401) when the header counts and is no
 *   insider's MCP key.
 */
export function identityWithoutBearer(
  config: RuntimeConfig,
  request: FastifyRequest,
  access: RouteAccess,
  query: AuthQuery,
): Identity | undefined {
  const identity = resolveIdentity(config, request, query, access.loginSeedKey);
  const header = request.headers[EVENT_KEY_HEADER];
  if (identity || !access.eventKeyHeader || header === undefined)
    return identity;
  return getUrlKey(query)
    ? undefined
    : mcpKeyIdentityOf(config, eventInsiderFor(config, header));
}

/** The entries an export link opens. */
const EXPORT_ENTRIES: ReadonlySet<ServerEntryName> = new Set([
  'export',
  'exportMermaid',
  'exportPlantUml',
]);

/**
 * The issuer of the export link a request to an export carries.
 */
export const exportLinkIssuer = (
  config: RuntimeConfig,
  entry: ServerEntryName,
  contentPath: string,
  query: AuthQuery,
): Identity | undefined =>
  EXPORT_ENTRIES.has(entry)
    ? resolveExportLinkIdentity(config, contentPath, query)
    : undefined;

/**
 * The issuer of the link a request without an identity carries, as that
 * identity stands now: an upload link on `fileUpload` (Decisions 97, 105), an
 * export link on the exports (Decision 232), a tools link on `toolsDownload` (spec 3.22 Design 5).
 */
export function linkIssuer(
  config: RuntimeConfig,
  request: FastifyRequest,
  entry: ServerEntryName,
  contentPath: string | undefined,
  query: AuthQuery,
): Identity | undefined {
  if (entry === 'fileUpload' && contentPath !== undefined)
    return resolveUploadLinkIdentity(config, contentPath, query);
  if (entry === 'toolsDownload')
    return resolveToolsLinkIdentity(
      config,
      (request.params as { file: string }).file,
      query,
    );
  return contentPath === undefined
    ? undefined
    : exportLinkIssuer(config, entry, contentPath, query);
}
