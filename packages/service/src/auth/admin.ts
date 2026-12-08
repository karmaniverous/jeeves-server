/**
 * Who is an admin (Decision 12, Decision 74): an identity with no scopes
 * configured, other than the server's own `_internal` machine key, which
 * signs export renders and share links but never administers the server,
 * and other than an MCP key, never an admin (Decision 38). One rule for the access hook, `authStatus.isAdmin` and the signers of
 * event links. Pure.
 *
 * @packageDocumentation
 */

import { INTERNAL_KEY_NAME, type NormalizedScopes } from '../config/types.js';
import type { Identity } from './credentials.js';
import { isMcpIdentity } from './mcpIdentity.js';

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

/**
 * Whether a resolved identity is an admin: an identity with no scopes that
 * is neither the `_internal` machine key nor an MCP key or a grant, which
 * is never an admin (Decision 38) and always carries the MCP fence
 * (Decision 71).
 *
 * @param identity - The identity.
 * @returns Whether it is.
 */
export const isAdminIdentity = (identity: Identity): boolean =>
  !isMcpIdentity(identity) &&
  identity.scopes.length === 0 &&
  isAdminScopes(
    null,
    identity.kind === 'machineKey' ? identity.name : undefined,
  );
