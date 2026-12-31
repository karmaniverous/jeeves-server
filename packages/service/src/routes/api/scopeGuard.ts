/**
 * Route-level guards: throw `SERVER_INSIDER_REQUIRED` when a route needs insider access, and `SERVER_OUT_OF_SCOPE` when the authenticated identity's scopes do not cover a content path. Defence in depth behind the access hook, and the only check for body-addressed routes.
 *
 * @packageDocumentation
 */

import type { Permission } from '@karmaniverous/jeeves-server-core';
import type { FastifyRequest } from 'fastify';

import { InsiderRequired, OutOfScope } from '../../api/errors.js';
import {
  type Allows,
  contentAccess,
  levelRefusal,
} from '../../auth/accessLevel.js';
import type { Identity } from '../../auth/credentials.js';
import { canAccessResolved } from '../../auth/resolvedScope.js';
import { getConfig } from '../../config/index.js';
import { getRoots } from '../../util/platform.js';

/** Message of `SERVER_INSIDER_REQUIRED` on insider-only routes. */
export const INSIDER_REQUIRED_ERROR = 'Insider access required';

/**
 * Require insider access (session, insider key or machine key). Share links
 * never pass.
 *
 * @param request - The request.
 * @throws `SERVER_INSIDER_REQUIRED` (403) without insider access.
 */
export function requireInsider(request: FastifyRequest): void {
  if (request.accessMode !== 'insider')
    throw new InsiderRequired(INSIDER_REQUIRED_ERROR);
}

/** A browse path with its leading slash. */
const slashed = (contentPath: string): string =>
  '/' + contentPath.replace(/^\/+/, '');

const rootsOf = () => getRoots(getConfig().roots);

/**
 * Require the caller's scopes to grant `contentPath` (leading slash
 * optional) at the level of the entry called, as spelt and as it resolves on
 * disk.
 *
 * @param request - The request.
 * @param contentPath - The content path the route addresses.
 * @throws `SERVER_OUT_OF_SCOPE` (403) outside the caller's scopes.
 */
export function requireInScope(
  request: FastifyRequest,
  contentPath: string,
): void {
  const urlPath = slashed(contentPath);
  if (!canAccessResolved(urlPath, request.scopes ?? [], rootsOf))
    throw new OutOfScope();
}

/**
 * The identity of an insider's request, for a check at a level by name.
 *
 * @param request - The request.
 * @returns The identity.
 * @throws `SERVER_INSIDER_REQUIRED` (403) when nobody was identified.
 */
export function requireIdentity(request: FastifyRequest): Identity {
  const identity = request.access?.identity;
  if (!identity) throw new InsiderRequired(INSIDER_REQUIRED_ERROR);
  return identity;
}

/**
 * What an insider may do with a file or folder, for an operation that needs
 * another level there than the entry called.
 *
 * @param request - The request.
 * @param urlPath - The browse path (leading `/`).
 * @returns Whether each level is allowed.
 */
export const identityAccess = (
  request: FastifyRequest,
  urlPath: string,
): Allows => contentAccess(requireIdentity(request), urlPath, rootsOf);

/**
 * Require a level on a path ({@link identityAccess}).
 *
 * @param request - The request.
 * @param urlPath - The browse path (leading `/`).
 * @param level - The level.
 * @throws `SERVER_OUT_OF_SCOPE` (403) without it.
 */
export function requireLevelOn(
  request: FastifyRequest,
  urlPath: string,
  level: Permission,
): void {
  const allows = identityAccess(request, urlPath);
  if (!allows(level)) throw levelRefusal(allows, level);
}
