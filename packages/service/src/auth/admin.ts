/**
 * Who is an admin (Decision 12, Decision 74): an identity with no scopes
 * configured, other than the server's own `_internal` machine key, which
 * signs export renders and share links but never administers the server.
 * One rule for the access hook, `authStatus.isAdmin` and the signers of
 * event links. Pure.
 *
 * @packageDocumentation
 */

import { INTERNAL_KEY_NAME, type NormalizedScopes } from '../config/types.js';

/**
 * Whether an identity is an admin.
 *
 * @param scopes - Its scopes: `null` when none are configured (unknown,
 *   `undefined`, is never an admin).
 * @param machineKeyName - Its machine key's name, when it is a machine key.
 * @returns Whether it is.
 */
export function isAdminScopes(
  scopes: NormalizedScopes | null | undefined,
  machineKeyName?: string | null,
): boolean {
  return scopes === null && machineKeyName !== INTERNAL_KEY_NAME;
}
