/**
 * Starting and ending grants (spec 3.19 §5.1, §5.4; Decisions 130, 136, 142): `createGrant` stores a new grant with its first token pair (replacing the insider's grant for that client and resource, whose tokens end), and `revokeGrant` deletes one and forgets its access tokens. Each logs its event; no token, hash or code is ever logged. Writes the grant store; logs events.
 *
 * @packageDocumentation
 */

import type {
  Grant,
  Permission,
  ResourceId,
} from '@karmaniverous/jeeves-server-core';

import {
  type GrantRevokedReason,
  logOperationEvent,
} from '../operationEvents.js';
import type { ActiveAuthorizationServer } from './runtime.js';
import { newGrantId, newOpaqueToken, tokenHash } from './tokens.js';

/** A token pair, as the token endpoint answers it (spec §6.4). */
export interface TokenPair {
  /** The access token. */
  accessToken: string;
  /** The refresh token. */
  refreshToken: string;
  /** Lifetime of the access token (seconds). */
  expiresIn: number;
  /** The grant's level. */
  permission: Permission;
}

/** What a new grant is for. */
export interface GrantRequest {
  /** The insider who allowed it. */
  insider: string;
  /** The client's `client_id`. */
  clientId: string;
  /** The client's name. */
  clientName: string;
  /** The resource. */
  resource: ResourceId;
  /** The level the insider chose. */
  permission: Permission;
}

/**
 * Issue an access token for a grant and pair it with a refresh token.
 *
 * @param as - The running authorization server.
 * @param grant - The grant.
 * @param refreshToken - The refresh token that goes with it.
 * @param now - The time now (ms).
 * @returns The pair.
 */
export const pairFor = (
  as: ActiveAuthorizationServer,
  grant: Grant,
  refreshToken: string,
  now: number,
): TokenPair => ({
  accessToken: as.tokens.issue(grant, as.settings.accessTokenTtlSeconds, now),
  refreshToken,
  expiresIn: as.settings.accessTokenTtlSeconds,
  permission: grant.permission,
});

/**
 * Forget a grant that ended: its access tokens and its remembered rotation.
 *
 * @param as - The running authorization server.
 * @param grant - The grant.
 * @param reason - Why it ended.
 * @param actor - Who ended it (an insider, or the `client_id`).
 */
export function forgetGrant(
  as: ActiveAuthorizationServer,
  grant: Grant,
  reason: GrantRevokedReason,
  actor: string,
): void {
  as.tokens.dropGrant(grant.id);
  as.rotations.forget(grant.id);
  logOperationEvent({
    kind: 'grant_revoked',
    actor,
    grantId: grant.id,
    clientId: grant.clientId,
    reason,
  });
}

/**
 * Store a new grant with its first token pair, replacing the insider's
 * grant for the same client and resource (Decision 136).
 *
 * @param as - The running authorization server.
 * @param request - What it is for.
 * @param now - The time now (ms).
 * @returns The grant and its tokens.
 */
export async function createGrant(
  as: ActiveAuthorizationServer,
  request: GrantRequest,
  now: number,
): Promise<{ grant: Grant; tokens: TokenPair }> {
  const refreshToken = newOpaqueToken();
  const at = new Date(now).toISOString();
  const grant: Grant = {
    id: newGrantId(),
    ...request,
    insider: request.insider.toLowerCase(),
    refresh: { current: tokenHash(refreshToken) },
    createdAt: at,
    lastRefreshedAt: at,
  };
  const replaced = await as.store.create(grant);
  if (replaced) forgetGrant(as, replaced, 'replaced', grant.insider);
  logOperationEvent({
    kind: 'grant_issued',
    actor: grant.insider,
    grantId: grant.id,
    clientId: grant.clientId,
    resource: grant.resource,
    permission: grant.permission,
  });
  return { grant, tokens: pairFor(as, grant, refreshToken, now) };
}

/**
 * End a grant: delete it and forget its tokens.
 *
 * @param as - The running authorization server.
 * @param id - The grant id.
 * @param reason - Why.
 * @param actor - Who ended it.
 * @returns The grant ended, or undefined when there was none.
 */
export async function revokeGrant(
  as: ActiveAuthorizationServer,
  id: string,
  reason: GrantRevokedReason,
  actor: string,
): Promise<Grant | undefined> {
  const grant = await as.store.remove(id);
  if (grant) forgetGrant(as, grant, reason, actor);
  return grant;
}
