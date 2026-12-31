/**
 * What the access hook records on a request once it has decided who is calling: the identity or the share credential, and the scopes that hold for the level of the call, as the one list the handlers read. Mutates the request.
 *
 * @packageDocumentation
 */

import {
  type Permission,
  permissionOf,
  SERVER_CATALOG,
  type ServerEntryName,
} from '@karmaniverous/jeeves-server-core';
import type { FastifyRequest } from 'fastify';

import type { Identity, ShareGrant } from '../auth/credentials.js';
import { scopesAt } from '../auth/scopeLevels.js';
import { INSIDER_REQUIRED_ERROR } from '../routes/api/scopeGuard.js';
import { InsiderRequired } from './errors.js';
import type { RouteAccess } from './routeAccess.js';

/**
 * The level a call to an entry needs.
 *
 * @param entry - The entry's name.
 * @returns Its level.
 */
export const levelOfEntry = (entry: ServerEntryName): Permission =>
  permissionOf(SERVER_CATALOG.byName(entry));

/**
 * Record an identity on the request.
 *
 * @param request - The request.
 * @param identity - Who is calling.
 * @param level - The level the entry needs.
 */
export function admitIdentity(
  request: FastifyRequest,
  identity: Identity,
  level: Permission,
): void {
  if (request.access) request.access.identity = identity;
  request.accessMode = 'insider';
  request.authSeed = identity.seed;
  request.scopes = scopesAt(identity.scopes, level);
  if (identity.email !== undefined) request.insiderEmail = identity.email;
  if (identity.keyAge !== undefined) request.keyAge = identity.keyAge;
}

/**
 * Record a share credential on the request, as an outsider: they only read.
 *
 * @param request - The request.
 * @param access - The entry's access.
 * @param grant - The verified share credential.
 * @throws `SERVER_INSIDER_REQUIRED` (403) on `content+insider` entries.
 */
export function admitOutsider(
  request: FastifyRequest,
  access: RouteAccess,
  grant: ShareGrant,
): void {
  if (access.class === 'content+insider')
    throw new InsiderRequired(INSIDER_REQUIRED_ERROR);
  request.accessMode = 'outsider';
  request.authSeed = grant.seed;
  request.scopes = scopesAt(grant.scopes, 'read');
  request.authMatchedPath = grant.matchedPath;
  if (grant.deepShareParams) request.deepShareParams = grant.deepShareParams;
}
