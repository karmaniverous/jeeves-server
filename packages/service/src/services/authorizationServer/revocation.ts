/**
 * Ending grants from outside the grant (spec 3.19 §5.4, §6.5; Decisions 142, 156): by a token presented at `/oauth2/revoke` (an access token not yet expired, or the grant's current or previous refresh token; another client's token ends nothing), and by session revocation (the insider's grants, or every grant for the server-wide cut-off). Each logs `grant_revoked`. Writes the grant store; logs events.
 *
 * @packageDocumentation
 */

import type { Grant } from '@karmaniverous/jeeves-server-core';

import { revokeGrant } from './grants.js';
import type { ActiveAuthorizationServer } from './runtime.js';
import { tokenHash } from './tokens.js';

/**
 * The live grant a token belongs to: an access token not yet expired, or
 * a refresh token (current or previous).
 *
 * @param as - The running authorization server.
 * @param token - The token.
 * @param now - The time now (ms).
 * @returns The grant, or undefined for a token unknown or ended.
 */
export function grantOfToken(
  as: ActiveAuthorizationServer,
  token: string,
  now: number,
): Grant | undefined {
  const access = as.tokens.lookup(token);
  if (access)
    return now < access.expiresAt ? as.store.get(access.grantId) : undefined;
  return as.store.findByRefreshHash(tokenHash(token))?.grant;
}

/**
 * Revoke the grant of a token (RFC 7009): its whole grant ends, whichever
 * token it was (Decision 142), unless the request names another client
 * (Decision 156). Holding the token is enough when no `client_id` is sent.
 *
 * @param as - The running authorization server.
 * @param token - The token presented.
 * @param clientId - The `client_id` sent, if any.
 * @param now - The time now (ms).
 * @returns The grant ended, or undefined when nothing was.
 */
export async function revokeByToken(
  as: ActiveAuthorizationServer,
  token: string,
  clientId: string | undefined,
  now: number,
): Promise<Grant | undefined> {
  const grant = grantOfToken(as, token, now);
  if (!grant) return undefined;
  if (clientId !== undefined && clientId !== grant.clientId) return undefined;
  return revokeGrant(as, grant.id, 'client', grant.insider);
}

/**
 * End the grants a session revocation covers (spec §5.4): the insider's
 * own, or every insider's for the server-wide cut-off.
 *
 * @param as - The running authorization server.
 * @param target - `self` or `all`.
 * @param email - The insider revoking (the actor; `self`'s insider).
 * @returns How many grants ended.
 */
export async function revokeSessionGrants(
  as: ActiveAuthorizationServer,
  target: 'self' | 'all',
  email: string,
): Promise<number> {
  const grants = target === 'self' ? as.store.listFor(email) : as.store.list();
  let ended = 0;
  for (const grant of grants)
    if (await revokeGrant(as, grant.id, 'sessions', email)) ended++;
  return ended;
}
