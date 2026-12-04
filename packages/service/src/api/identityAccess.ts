/**
 * What an entry's access options refuse of a resolved identity, before any scope check: an MCP key on an entry without `mcpKey` (Decision 48), any identity but a session on a `sessionOnly` entry, anything but an admin on an `admin` entry (Decisions 12, 38), and a scoped machine key on a `noScopedMachineKey` entry (Decisions 28, 29). Pure.
 *
 * @packageDocumentation
 */

import { isAdminIdentity } from '../auth/admin.js';
import type { Identity } from '../auth/credentials.js';
import { Forbidden } from './errors.js';
import type { RouteAccess } from './routeAccess.js';

/** Message of `SERVER_FORBIDDEN` on `admin` entries. */
export const UNSCOPED_INSIDER_REQUIRED_ERROR =
  'Unscoped insider access required';

/** Message of `SERVER_FORBIDDEN` on `noScopedMachineKey` entries. */
export const SCOPED_MACHINE_KEY_ERROR =
  'Scoped machine keys may not call this route';

/** Message of `SERVER_FORBIDDEN` for an MCP key on an entry without `mcpKey`. */
export const MCP_KEY_ROUTE_ERROR = 'MCP keys may not call this route';

/** Message of `SERVER_FORBIDDEN` on `sessionOnly` entries. */
export const SESSION_REQUIRED_ERROR = 'Browser session required';

/**
 * The calling browser session, checked again by a `sessionOnly` handler
 * whose work belongs to that identity (its MCP key, its re-issued
 * cookie): the access hook admits nothing else.
 *
 * @param identity - The identity the access hook resolved.
 * @returns It, with its email.
 * @throws `SERVER_FORBIDDEN` for any other identity.
 */
export function requireSession(
  identity: Identity | undefined,
): Identity & { email: string } {
  if (identity?.kind !== 'session' || !identity.email)
    throw new Forbidden(SESSION_REQUIRED_ERROR);
  return { ...identity, email: identity.email };
}

/**
 * Refuse an identity the entry's access options don't admit.
 *
 * @param access - The entry's access.
 * @param identity - Who is calling.
 * @throws `SERVER_FORBIDDEN` (403), with the rule's message.
 */
export function refuseIdentity(access: RouteAccess, identity: Identity): void {
  if (identity.kind === 'mcpKey' && !access.mcpKey)
    throw new Forbidden(MCP_KEY_ROUTE_ERROR);
  if (access.sessionOnly && identity.kind !== 'session')
    throw new Forbidden(SESSION_REQUIRED_ERROR);
  if (access.class === 'admin' && !isAdminIdentity(identity))
    throw new Forbidden(UNSCOPED_INSIDER_REQUIRED_ERROR);
  if (
    access.noScopedMachineKey &&
    identity.kind === 'machineKey' &&
    identity.scopes.length > 0
  )
    throw new Forbidden(SCOPED_MACHINE_KEY_ERROR);
}
