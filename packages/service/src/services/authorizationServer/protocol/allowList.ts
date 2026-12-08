/**
 * `matchesAllowList`: whether a CIMD `client_id` is on `clients.allow`, comparing parsed URLs as spec §7 defines, never strings, with core's `parsePlainHttpsUrl` (the parser the config schema validates each entry with).
 *
 * Pure. Scheme (`https` only), host and port must be equal. An entry whose
 * path ends with `/` is a prefix of the `client_id`'s path; any other entry
 * matches only the identical URL. A `client_id` with a query, fragment or user
 * info matches nothing, and so does an entry that isn't an `https` URL. So
 * `https://claude.ai` never matches `https://claude.ai.evil.example/…`, and
 * `https://claude.ai/oauth/` never matches `https://claude.ai/oauthx/…`.
 *
 * @packageDocumentation
 */

import { parsePlainHttpsUrl } from '@karmaniverous/jeeves-server-core';

/**
 * Whether one allow-list entry admits a parsed `client_id`.
 *
 * @param clientId - The parsed `client_id`.
 * @param entry - One `clients.allow` entry.
 * @returns Whether the entry matches.
 */
function entryMatches(clientId: URL, entry: string): boolean {
  const allowed = parsePlainHttpsUrl(entry);
  if (!allowed) return false;
  if (allowed.host !== clientId.host) return false;
  return allowed.pathname.endsWith('/')
    ? clientId.pathname.startsWith(allowed.pathname)
    : allowed.pathname === clientId.pathname;
}

/**
 * Whether a `client_id` is admitted by `clients.allow`.
 *
 * @param clientId - The `client_id` of the request.
 * @param allow - The allow-list entries.
 * @returns `true` when some entry matches the parsed `client_id`.
 */
export function matchesAllowList(
  clientId: string,
  allow: readonly string[],
): boolean {
  const parsed = parsePlainHttpsUrl(clientId);
  return parsed !== undefined && allow.some((e) => entryMatches(parsed, e));
}
