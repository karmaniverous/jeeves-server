/**
 * The Connected apps card's wording (spec 3.19 §8.2; Decisions 128, 141, 163): what a grant's level allows in plain words, and the host that vouches for an app (its `client_id`'s, since its name is self-asserted). Pure.
 */
import {
  type Permission,
  PERMISSION_WORDS,
  PERMISSIONS,
} from '@karmaniverous/jeeves-server-core/catalog';

/**
 * What a level allows, its own words and every level's before it
 * (Decision 141: `write` includes `read`, `destructive` both).
 *
 * @param level - The grant's level.
 * @returns The words, joined.
 */
export const levelAllows = (level: Permission): string =>
  PERMISSIONS.slice(0, PERMISSIONS.indexOf(level) + 1)
    .map((l) => PERMISSION_WORDS[l])
    .join('; ');

/**
 * The host of a client's `client_id` (Decision 163), or null for a client
 * configured on this server, whose `client_id` isn't a URL.
 *
 * @param clientId - The `client_id`.
 * @returns Its host, or null.
 */
export function clientHostOf(clientId: string): string | null {
  if (!URL.canParse(clientId)) return null;
  const url = new URL(clientId);
  return url.protocol === 'https:' ? url.host : null;
}
