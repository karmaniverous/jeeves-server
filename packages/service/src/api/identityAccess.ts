/**
 * What an entry's access options refuse of a resolved identity, before any scope check: a bearer credential (an MCP key, a grant's access token) on an entry of another resource or none (Decisions 48, 127), a grant below the level the entry's `kind` needs, naming the missing permission (Decisions 128, 141), any identity but a session on a `sessionOnly` entry, any identity but a bearer on a `bearerOnly` entry (Decision 179), naming the level it needs, anything but an admin on an `admin` entry (Decisions 12, 38), and a scoped machine key on a `noScopedMachineKey` entry (Decisions 28, 29). Pure.
 *
 * @packageDocumentation
 */

import {
  type Permission,
  permissionIncludes,
} from '@karmaniverous/jeeves-server-core';

import { isAdminIdentity } from '../auth/admin.js';
import type { Identity } from '../auth/credentials.js';
import { isMcpIdentity } from '../auth/mcpIdentity.js';
import { Forbidden } from './errors.js';
import type { RouteAccess } from './routeAccess.js';

/** Message of `SERVER_FORBIDDEN` on `admin` entries. */
export const UNSCOPED_INSIDER_REQUIRED_ERROR =
  'Unscoped insider access required';

/** Message of `SERVER_FORBIDDEN` on `noScopedMachineKey` entries. */
export const SCOPED_MACHINE_KEY_ERROR =
  'Scoped machine keys may not call this route';

/** Message of `SERVER_FORBIDDEN` for an MCP key on an entry of no resource. */
export const MCP_KEY_ROUTE_ERROR = 'MCP keys may not call this route';

/** Message of `SERVER_FORBIDDEN` for an access token on another resource's entry. */
export const ACCESS_TOKEN_ROUTE_ERROR =
  'This access token may not call this route';

/**
 * Message of `SERVER_FORBIDDEN` for a grant below the entry's level
 * (Decisions 128, 141, 146): it names the missing permission.
 *
 * @param needed - The permission the entry needs.
 * @param held - The grant's level.
 * @returns The message.
 */
export const missingPermissionError = (needed: string, held: string): string =>
  `This needs the ${needed} permission, and this connection was granted ${held}: reconnect the app and allow ${needed} to do this`;

/**
 * Message of `SERVER_FORBIDDEN` for a credential that is no bearer on a
 * `bearerOnly` entry: it names the permission the entry needs.
 *
 * @param needed - The permission the entry needs.
 * @returns The message.
 */
export const bearerRequiredError = (needed: string): string =>
  `This needs the ${needed} permission through /mcp: call it from an app connected with ${needed}, or with an MCP key`;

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
 * @param kind - The entry's catalog `kind`: the level a bearer credential
 *   needs (default `read`, which every level includes).
 * @throws `SERVER_FORBIDDEN` (403), with the rule's message.
 */
export function refuseIdentity(
  access: RouteAccess,
  identity: Identity,
  kind: Permission = 'read',
): void {
  if (isMcpIdentity(identity)) {
    // An MCP key is for `mcp` with every level (Decisions 127, 134); a grant
    // without a level of its own holds the lowest (fail closed).
    const resource = identity.resource ?? 'mcp';
    const level =
      identity.permission ??
      (identity.kind === 'mcpKey' ? 'destructive' : 'read');
    if (resource !== access.resource)
      throw new Forbidden(
        identity.kind === 'mcpKey'
          ? MCP_KEY_ROUTE_ERROR
          : ACCESS_TOKEN_ROUTE_ERROR,
      );
    if (!permissionIncludes(level, kind))
      throw new Forbidden(missingPermissionError(kind, level));
  } else if (access.bearerOnly) throw new Forbidden(bearerRequiredError(kind));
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
