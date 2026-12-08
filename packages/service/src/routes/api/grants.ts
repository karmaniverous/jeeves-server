/**
 * Grant API routes (spec 3.19 §8.1, Decision 144): `grants` (GET /api/grants) lists the calling insider's grants that still count (Connected apps: not idle, not past a session cut-off) with when each expires; `grantRevoke` (DELETE /api/grants/:id) ends one of them (`grant_revoked`, reason `insider`). Browser sessions only. Always registered: with the authorization server off, `grants` answers `[]` and `grantRevoke` 404, as it does for an unknown id or another insider's grant. Never cached. Reads and writes the grant store.
 *
 * @packageDocumentation
 */

import type { GrantSummary } from '@karmaniverous/jeeves-server-core';

import { NotFound } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { requireSession } from '../../api/identityAccess.js';
import { getConfig } from '../../config/index.js';
import {
  grantExpiresAt,
  grantRefusal,
} from '../../services/authorizationServer/grantLife.js';
import { revokeGrant } from '../../services/authorizationServer/grants.js';
import { activeAuthorizationServer } from '../../services/authorizationServer/runtime.js';

/** Grant replies are personal: never cached. */
const NO_STORE = { 'cache-control': 'no-store' } as const;

/** Message of `SERVER_NOT_FOUND` for a grant the caller can't revoke. */
export const GRANT_NOT_FOUND_ERROR = 'No such connected app';

/** The grant handlers. */
export const grantHandlers: HandlersFor<'grants' | 'grantRevoke'> = {
  grants: (_input, request) => {
    const { email } = requireSession(request.access?.identity);
    const config = getConfig();
    const as = activeAuthorizationServer(config);
    if (!as) return Promise.resolve(ok([], NO_STORE));
    const idleDays = as.settings.grantIdleDays;
    const now = Date.now();
    // Only grants that still count: an idle one waits for the sweep, and
    // one past a session cut-off for session revocation, which deletes it.
    const live = as.store
      .listFor(email)
      .filter(
        (grant) =>
          !grantRefusal(
            config,
            idleDays,
            grant,
            now,
            Date.parse(grant.lastRefreshedAt),
          ),
      );
    const grants: GrantSummary[] = live.map((grant) => ({
      id: grant.id,
      clientId: grant.clientId,
      clientName: grant.clientName,
      resource: grant.resource,
      permission: grant.permission,
      createdAt: grant.createdAt,
      lastRefreshedAt: grant.lastRefreshedAt,
      expiresAt: new Date(grantExpiresAt(grant, idleDays)).toISOString(),
    }));
    return Promise.resolve(ok(grants, NO_STORE));
  },
  grantRevoke: async ({ params }, request) => {
    const { email } = requireSession(request.access?.identity);
    const as = activeAuthorizationServer(getConfig());
    const grant = as?.store.get(params.id);
    if (!as || grant?.insider !== email.toLowerCase())
      throw new NotFound(GRANT_NOT_FOUND_ERROR);
    // Gone either way when another revocation won the race.
    await revokeGrant(as, grant.id, 'insider', email);
    return ok({ id: grant.id }, NO_STORE);
  },
};
