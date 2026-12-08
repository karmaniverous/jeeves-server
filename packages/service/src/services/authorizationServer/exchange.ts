/**
 * The authorization-code exchange (spec 3.19 §5.1 points 5-6, §6.5): the code is used up on its first presentation; it must be fresh, presented by the client it was issued to with the same redirect URI, and pass PKCE; the resource named must be the code's (`invalid_target`); its insider must still be in config, and no session revocation may have come since the consent. Then the grant is created (replacing any grant of the same insider, client and resource). A code presented a second time revokes the grant its first exchange created (RFC 6749 §4.1.2), logging `grant_reused` and `grant_revoked` (`reused`). Writes the grant store; logs events.
 *
 * @packageDocumentation
 */

import type { ResourceId } from '@karmaniverous/jeeves-server-core';

import { findInsider } from '../../auth/resolve.js';
import type { RuntimeConfig } from '../../config/types.js';
import { logOperationEvent } from '../operationEvents.js';
import { cutOffEnds } from './grantLife.js';
import { createGrant, revokeGrant, type TokenPair } from './grants.js';
import { OFFLINE_ACCESS } from './metadata.js';
import {
  oauthError,
  type OAuthErrorBody,
  verifyPkceS256,
} from './protocol/index.js';
import { sameResource } from './resources.js';
import type { ActiveAuthorizationServer } from './runtime.js';

/** An authorization-code request, as parsed. */
export interface CodeExchange {
  /** The code. */
  code: string;
  /** The redirect URI sent. */
  redirectUri: string;
  /** The `client_id` sent. */
  clientId: string;
  /** The PKCE verifier. */
  codeVerifier: string;
  /** The resource named (or the only one). */
  resource: ResourceId;
}

/** A token request's outcome: a pair and its `scope`, or an RFC 6749 error. */
export type TokenOutcome =
  | { ok: true; tokens: TokenPair; scope: string }
  | { ok: false; error: OAuthErrorBody };

/**
 * End the grant a reused code created: `grant_reused`, then
 * `grant_revoked` (`reused`).
 *
 * @param as - The running authorization server.
 * @param grantId - The grant.
 */
async function revokeReused(
  as: ActiveAuthorizationServer,
  grantId: string,
): Promise<void> {
  const grant = as.store.get(grantId);
  if (!grant) return;
  logOperationEvent({
    kind: 'grant_reused',
    actor: grant.insider,
    grantId,
    clientId: grant.clientId,
  });
  await revokeGrant(as, grantId, 'reused', grant.insider);
}

/** `invalid_grant`, with a description. */
const invalidGrant = (description: string): TokenOutcome => ({
  ok: false,
  error: oauthError('invalid_grant', description),
});

/**
 * Exchange an authorization code for a grant and its first tokens.
 *
 * @param as - The running authorization server.
 * @param config - The running config (insiders).
 * @param request - The exchange.
 * @param now - The time now (ms).
 * @returns The tokens and `scope`, or the error to answer.
 */
export async function exchangeCode(
  as: ActiveAuthorizationServer,
  config: RuntimeConfig,
  request: CodeExchange,
  now: number,
): Promise<TokenOutcome> {
  const redeemed = as.codes.redeem(request.code, now);
  if (redeemed.status === 'used') {
    if (redeemed.grantId !== undefined)
      await revokeReused(as, redeemed.grantId);
    return invalidGrant('the code was already used');
  }
  if (redeemed.status === 'unknown')
    return invalidGrant('the code is unknown or expired');

  const { binding } = redeemed;
  if (binding.clientId !== request.clientId)
    return invalidGrant('the code was issued to another client');
  if (binding.redirectUri !== request.redirectUri)
    return invalidGrant('redirect_uri is not the one the code was sent to');
  if (!verifyPkceS256(request.codeVerifier, binding.codeChallenge))
    return invalidGrant('code_verifier does not match the code challenge');
  if (!sameResource(binding.resource, request.resource))
    return {
      ok: false,
      error: oauthError('invalid_target', 'the code is for another resource'),
    };
  const insider = findInsider(config.resolvedInsiders, binding.insider);
  if (!insider?.seed)
    return invalidGrant('the insider who allowed it may no longer sign in');
  // A session revocation since the consent ends its code too (spec §5.4).
  if (cutOffEnds(config, insider, redeemed.issuedAt))
    return invalidGrant('the code predates a session revocation');

  const { grant, tokens } = await createGrant(
    as,
    {
      insider: binding.insider,
      clientId: binding.clientId,
      clientName: binding.clientName,
      resource: binding.resource,
      permission: binding.permission,
    },
    now,
  );
  if (as.codes.recordGrant(request.code, grant.id)) {
    // Presented again while the grant was being created.
    await revokeReused(as, grant.id);
    return invalidGrant('the code was already used');
  }
  return {
    ok: true,
    tokens,
    scope: binding.offlineAccess
      ? `${grant.permission} ${OFFLINE_ACCESS}`
      : grant.permission,
  };
}
