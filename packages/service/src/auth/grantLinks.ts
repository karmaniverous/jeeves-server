/**
 * Links minted through a grant (spec 3.19 §5.4): a download or upload link a grant's access token asks for is signed with the insider's login seed, as a session's would be (Decision 50), and over the grant id, under labels of their own. It names no grant in its URL: it is checked against each live grant in turn, so it opens nothing once its grant is revoked, idle-expired, replaced or ended with the insider's sessions. A download link also opens its file only while the grant's identity (the insider's scopes and the MCP fence) may read it. Reads the running authorization server; pure apart from the fence's file system lookups.
 *
 * @packageDocumentation
 */

import type { Grant } from '@karmaniverous/jeeves-server-core';
import { getUrlKey } from '@karmaniverous/jeeves-server-core';

import type { ResolvedInsider, RuntimeConfig } from '../config/types.js';
import {
  grantInsider,
  grantRefusal,
} from '../services/authorizationServer/grantLife.js';
import { activeAuthorizationServer } from '../services/authorizationServer/runtime.js';
import { timingSafeEqual } from '../util/crypto.js';
import { getRoots } from '../util/platform.js';
import { mcpKeyIdentityOf } from './bearer.js';
import type { ShareGrant } from './credentials.js';
import { computeFileLinkKey } from './fileLinkKeys.js';
import { isLive } from './keys.js';
import type { AuthQuery } from './resolve.js';
import { canAccessResolved } from './resolvedScope.js';

/** A grant that still counts, with the insider who signs its links. */
export interface LiveGrant {
  /** The grant. */
  grant: Grant;
  /** Its insider, in config with a login seed. */
  insider: ResolvedInsider & { seed: string };
}

/**
 * Every grant that still counts now: not idle-expired, its insider in
 * config with a login seed, last refreshed after every session cut-off.
 *
 * @param config - Runtime config.
 * @param now - The time now (ms).
 * @returns The grants, none while the authorization server is off.
 */
export function liveGrants(config: RuntimeConfig, now: number): LiveGrant[] {
  const as = activeAuthorizationServer(config);
  if (!as) return [];
  return as.store.list().flatMap((grant) => {
    const refused = grantRefusal(
      config,
      as.settings.grantIdleDays,
      grant,
      now,
      Date.parse(grant.lastRefreshedAt),
    );
    const insider = grantInsider(config, grant);
    return !refused && insider?.seed
      ? [{ grant, insider: { ...insider, seed: insider.seed } }]
      : [];
  });
}

/**
 * The share credential of a download link minted through a live grant,
 * for exactly `contentPath`.
 *
 * @param config - Runtime config.
 * @param contentPath - The decoded content path.
 * @param query - The raw query.
 * @returns The credential (as the insider's), or undefined.
 */
export function verifyGrantFileLink(
  config: RuntimeConfig,
  contentPath: string,
  query: AuthQuery,
): ShareGrant | undefined {
  const key = getUrlKey(query);
  const { exp } = query;
  if (!key || typeof exp !== 'string' || !isLive(exp)) return undefined;
  const found = liveGrants(config, Date.now()).find(({ grant, insider }) =>
    timingSafeEqual(
      key,
      computeFileLinkKey(insider.seed, contentPath, exp, grant.id),
    ),
  );
  const identity =
    found && mcpKeyIdentityOf(config, found.insider, found.grant);
  if (
    !found ||
    !identity ||
    !canAccessResolved(contentPath, identity.scopes, () =>
      getRoots(config.roots),
    )
  )
    return undefined;
  return {
    seed: found.insider.seed,
    scopes: found.insider.scopes,
    matchedPath: contentPath,
  };
}
