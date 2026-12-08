/**
 * A refresh (spec 3.19 §5.2; Decisions 130, 141, 154): the grant is found by the refresh token's hash and rotated under its file's lock. The current token rotates to a new pair; the previous one within 30 seconds of the rotation gets the remembered pair, or, when a restart lost it, rotates again; the previous one later is a replay, which revokes the grant (`grant_reused`). An unknown token, or a grant idle-expired, without its insider or issued before a cut-off, answers `invalid_grant`. The grant's level never changes here. Writes the grant store; logs events.
 *
 * @packageDocumentation
 */

import type { Grant, ResourceId } from '@karmaniverous/jeeves-server-core';

import type { RuntimeConfig } from '../../config/types.js';
import { logOperationEvent } from '../operationEvents.js';
import { grantRefusal } from './grantLife.js';
import { forgetGrant, pairFor, type TokenPair } from './grants.js';
import type { GrantTransaction } from './grantStore.js';
import { sameResource } from './resources.js';
import { REFRESH_GRACE_MS } from './rotations.js';
import type { ActiveAuthorizationServer } from './runtime.js';
import { newOpaqueToken, tokenHash } from './tokens.js';

/** A refresh's outcome: a pair, `invalid_grant`, or `invalid_target`. */
export type RefreshResult =
  | { ok: true; tokens: TokenPair; grant: Grant }
  | { ok: false; error: 'invalid_grant' | 'invalid_target' };

/** Who presents the refresh token, and for what (the token endpoint). */
export interface RefreshPresenter {
  /** The `client_id` sent: a token of another client is `invalid_grant`. */
  clientId: string;
  /** The resource named: another than the grant's is `invalid_target`. */
  resource: ResourceId;
}

/** The refusal every failed refresh answers (spec §6.5). */
const INVALID_GRANT = { ok: false, error: 'invalid_grant' } as const;

/**
 * Rotate a grant's refresh token: a fresh pair, the presented token's hash
 * kept as the previous one, remembered for the grace.
 *
 * @param as - The running authorization server.
 * @param tx - The grant, under its lock.
 * @param grant - The grant as it stands.
 * @param presentedHash - The hash of the token presented.
 * @param now - The time now (ms).
 * @returns The new pair, and the grant as rotated.
 */
async function rotate(
  as: ActiveAuthorizationServer,
  tx: GrantTransaction,
  grant: Grant,
  presentedHash: string,
  now: number,
): Promise<{ tokens: TokenPair; grant: Grant }> {
  const refreshToken = newOpaqueToken();
  const at = new Date(now).toISOString();
  const rotated: Grant = {
    ...grant,
    refresh: {
      current: tokenHash(refreshToken),
      previous: presentedHash,
      rotatedAt: at,
    },
    lastRefreshedAt: at,
  };
  await tx.save(rotated);
  const pair = pairFor(as, rotated, refreshToken, now);
  as.rotations.remember(grant.id, presentedHash, pair, now + REFRESH_GRACE_MS);
  return { tokens: pair, grant: rotated };
}

/**
 * Refresh a grant's tokens with a refresh token.
 *
 * @param as - The running authorization server.
 * @param config - The running config (insiders and cut-offs).
 * @param refreshToken - The refresh token presented.
 * @param now - The time now (ms).
 * @param presenter - The client and resource the request names, checked
 *   before anything rotates (spec §6.5).
 * @returns The new pair, `invalid_grant`, or `invalid_target`.
 */
export async function refreshGrant(
  as: ActiveAuthorizationServer,
  config: RuntimeConfig,
  refreshToken: string,
  now: number,
  presenter?: RefreshPresenter,
): Promise<RefreshResult> {
  const presented = tokenHash(refreshToken);
  const found = as.store.findByRefreshHash(presented);
  if (!found) return INVALID_GRANT;

  return as.store.transact(found.grant.id, async (tx) => {
    // The grant as it stands under the lock: a concurrent refresh may have
    // rotated it, or a revocation deleted it, since it was found.
    const grant = tx.grant;
    if (!grant) return INVALID_GRANT;
    if (presenter && presenter.clientId !== grant.clientId)
      return INVALID_GRANT;
    if (presenter && !sameResource(presenter.resource, grant.resource))
      return { ok: false, error: 'invalid_target' } as const;
    const issuedAt = Date.parse(grant.lastRefreshedAt);
    if (grantRefusal(config, as.settings.grantIdleDays, grant, now, issuedAt))
      return INVALID_GRANT;

    if (grant.refresh.current === presented)
      return { ok: true, ...(await rotate(as, tx, grant, presented, now)) };
    if (grant.refresh.previous !== presented) return INVALID_GRANT;

    const rotatedAt = Date.parse(grant.refresh.rotatedAt ?? '');
    if (now - rotatedAt < REFRESH_GRACE_MS) {
      // A retry or a second tab: the same pair, or, after a restart lost
      // it, a fresh rotation (Decision 154).
      const remembered = as.rotations.recall(grant.id, presented, now);
      return remembered
        ? { ok: true, tokens: remembered, grant }
        : { ok: true, ...(await rotate(as, tx, grant, presented, now)) };
    }

    // A replay: the grant ends (Decision 130).
    await tx.remove();
    logOperationEvent({
      kind: 'grant_reused',
      actor: grant.insider,
      grantId: grant.id,
      clientId: grant.clientId,
    });
    forgetGrant(as, grant, 'reused', grant.insider);
    return INVALID_GRANT;
  });
}
