/**
 * Auth status API route.
 *
 * Handler: `authStatus` (GET /api/auth/status).
 *
 * A `public` entry: the access hook resolves the caller's session or, under
 * `Authorization: Bearer`, MCP key or grant access token (never failing the
 * request), which this route reports with `via`, the identity's kind (spec
 * 3.19 §8.1), and for a grant its client and level; otherwise a key in `k` is checked against the `path`
 * query, as a share link opening that path. Under a bearer header the URL
 * credentials are ignored (the hook empties `credentialQuery`), so a token
 * that is no MCP key reports an anonymous caller (Decision 59). With `check`
 * it also answers which level the caller has on each path.
 *
 * @packageDocumentation
 */

import {
  type AuthStatusResponse,
  getUrlKey,
  type Permission,
} from '@karmaniverous/jeeves-server-core';
import type { FastifyRequest } from 'fastify';

import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { isAdminScopes } from '../../auth/admin.js';
import type { Identity } from '../../auth/credentials.js';
import { isMcpIdentity } from '../../auth/mcpIdentity.js';
import {
  type AuthQuery,
  extractDeepParams,
  findInsider,
  resolveKeyAuth,
} from '../../auth/resolve.js';
import { sessionPicture } from '../../auth/session.js';
import { getConfig } from '../../config/index.js';
import { activeAuthorizationServer } from '../../services/authorizationServer/runtime.js';
import { getRoots } from '../../util/platform.js';
import { accessAnswers } from './accessLevels.js';

/**
 * A grant identity's client and level, for `authStatus`.
 *
 * @param identity - The identity.
 * @returns Them, or nothing for any other identity (or a grant just gone).
 */
function grantOf(identity: Identity): {
  client?: { id: string; name: string };
  permission?: Permission;
} {
  if (identity.kind !== 'grant' || identity.grantId === undefined) return {};
  const grant = activeAuthorizationServer(getConfig())?.store.get(
    identity.grantId,
  );
  if (!grant) return {};
  return {
    client: { id: grant.clientId, name: grant.clientName },
    permission: grant.permission,
  };
}

/**
 * Who the caller is (session, MCP key, grant, or a key for `path`) and through what (`via`), and
 * whether it is an admin (an insider identity with no scopes, not
 * `_internal`; the web UI's Event link is for admins only, Decision 74).
 *
 * @param request - The request.
 * @returns The reply, without the answers to `check`.
 */
function statusOf(request: FastifyRequest): AuthStatusResponse {
  const config = getConfig();

  // The session the access hook resolved
  const identity = request.access?.identity;
  if (identity?.kind === 'session') {
    const insider = findInsider(config.resolvedInsiders, identity.name);
    return {
      authenticated: true,
      email: identity.name,
      picture: sessionPicture(request, config.sessionSecret),
      isInsider: !!insider?.seed,
      isAdmin: !!insider?.seed && isAdminScopes(insider.scopes),
      keyCreatedAt: insider?.keyCreatedAt ?? null,
      searchEnabled: true,
      via: identity.kind,
    };
  }

  // The MCP key or grant the access hook resolved: an insider, never an
  // admin (Decision 38); a grant with its client and level.
  if (identity && isMcpIdentity(identity)) {
    const insider = findInsider(config.resolvedInsiders, identity.name);
    return {
      authenticated: true,
      email: identity.name,
      isInsider: true,
      isAdmin: false,
      keyCreatedAt: insider?.keyCreatedAt ?? null,
      searchEnabled: true,
      via: identity.kind,
      ...grantOf(identity),
    };
  }

  // Try key-based auth
  if (config.authModes.includes('keys')) {
    // The raw query the access hook kept: the validated one has no
    // credentials.
    const query: AuthQuery & { path?: string } = request.credentialQuery ?? {};
    const keyResult = resolveKeyAuth(
      config,
      query.path ?? '/',
      getUrlKey(query),
      query.exp,
      extractDeepParams(query),
    );
    if (keyResult.valid)
      return {
        authenticated: true,
        email: `key:${String(keyResult.keyName)}`,
        isInsider: keyResult.mode === 'insider',
        isAdmin:
          keyResult.mode === 'insider' &&
          isAdminScopes(keyResult.scopes, keyResult.keyName),
        keyCreatedAt: null,
        // The identity the hook resolved from the same key (a machine
        // key); a share key is none.
        ...(identity ? { via: identity.kind } : {}),
      };
  }

  return { authenticated: false, isInsider: false };
}

/**
 * `authStatus`: {@link statusOf} the caller and, with `check`, their access
 * level on each path. Only an identity gets that answer: a share credential
 * has none of its own.
 */
export const authStatusHandlers: HandlersFor<'authStatus'> = {
  authStatus: ({ query: { check } }, request) => {
    const identity = request.access?.identity;
    const access =
      identity && check !== undefined
        ? accessAnswers(identity, check, getRoots(getConfig().roots))
        : undefined;
    return Promise.resolve(
      ok({ ...statusOf(request), ...(access ? { access } : {}) }),
    );
  },
};
