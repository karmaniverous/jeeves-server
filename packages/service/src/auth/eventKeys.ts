/**
 * Event (webhook) keys for `/event` (Decision 74). An event link is signed
 * with a seed derived from the caller's own seed for this purpose alone, so
 * no insider's share key (a path key, an expiring key or an ancestor's key,
 * all signed with the seed itself) can ever be an event link. A machine
 * key's 3.16 credentials are still accepted at `/event`, as before
 * (Decision 49): its plain path key for `/event`, and with it the keys
 * `verifyKey` accepts for that path (the machine key's insider key, and a
 * path key of the root `/`), so a share of everything signed with a
 * machine key's own seed can still trigger a webhook.
 *
 * @packageDocumentation
 */

import { getUrlKey } from '@karmaniverous/jeeves-server-core';

import { Unauthorized } from '../api/errors.js';
import type { RuntimeConfig } from '../config/types.js';
import {
  computeOutsiderKeyWithExpiry,
  computePathKey,
  timingSafeEqual,
} from '../util/crypto.js';
import { isAdminScopes } from './admin.js';
import { deriveSeed } from './derivedSeed.js';
import { verifyKey } from './keys.js';
import type { AuthQuery } from './resolve.js';
import { canAccessPath } from './scopeAccess.js';
import { scopesAt } from './scopeLevels.js';

/** The path event keys are signed for. */
export const EVENT_KEY_PATH = '/event';

/** The label the event-link seed is derived under. */
const EVENT_SEED_LABEL = 'jeeves-server:event-link';

/**
 * The event key for a seed, expiring when `exp` is given.
 *
 * @param seed - The caller's own seed.
 * @param exp - Expiry (Unix ms, as a string), if any.
 * @returns The key for `/event?k=`.
 */
export function signEventKey(seed: string, exp?: string): string {
  const derived = deriveSeed(seed, EVENT_SEED_LABEL);
  return exp
    ? computeOutsiderKeyWithExpiry(derived, EVENT_KEY_PATH, exp)
    : computePathKey(derived, EVENT_KEY_PATH);
}

/** Whether `key` is `seed`'s event key, unexpired when `exp` is given. */
function isEventKey(seed: string, key: string, exp?: string): boolean {
  if (exp !== undefined) {
    const expiry = Number(exp);
    if (!/^\d+$/.test(exp) || expiry < Date.now()) return false;
  }
  return timingSafeEqual(key, signEventKey(seed, exp));
}

/**
 * The key a webhook's `k` is valid for `/event` under: an event link signed
 * by an unscoped insider or an unscoped machine key (`eventLink`), or a
 * machine key's 3.16 event key.
 *
 * @param config - Runtime config.
 * @param query - The raw query.
 * @returns The key's name (machine key name or insider email).
 * @throws `SERVER_UNAUTHORIZED` (401) otherwise.
 */
export function eventKeyFor(config: RuntimeConfig, query: AuthQuery): string {
  const key = getUrlKey(query);
  if (!key) throw new Unauthorized('Unauthorized');

  const signers = [
    ...config.resolvedKeys
      .filter((rk) => isAdminScopes(rk.scopes, rk.name))
      .map((rk) => ({ name: rk.name, seed: rk.seed })),
    ...config.resolvedInsiders
      .filter((ri) => ri.seed && isAdminScopes(ri.scopes))
      .map((ri) => ({ name: ri.email, seed: ri.seed })),
  ];
  const signer = signers.find((s) => isEventKey(s.seed, key, query.exp));
  if (signer) return signer.name;

  // 3.16: a machine key's path key for /event (no expiry), whose scopes, if
  // any, must allow writing there.
  const legacy = verifyKey(
    config.resolvedKeys,
    EVENT_KEY_PATH,
    key,
    undefined,
    [],
    undefined,
    false,
    (path, scopes) => canAccessPath(path, scopesAt(scopes, 'write')),
  );
  if (legacy.valid && legacy.keyName) return legacy.keyName;
  throw new Unauthorized('Unauthorized');
}
