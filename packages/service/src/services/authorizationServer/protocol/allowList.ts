/**
 * `matchesAllowList`: whether a CIMD `client_id` is on `clients.allow`, comparing parsed URLs as spec §7 defines, never strings.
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

/**
 * Parse an `https` URL with no query, fragment or user info.
 *
 * @param value - The text to parse.
 * @returns The URL, or `undefined` when it is anything else.
 */
export function parsePlainHttpsUrl(value: string): URL | undefined {
  if (!URL.canParse(value)) return undefined;
  const url = new URL(value);
  if (url.protocol !== 'https:') return undefined;
  if (url.username || url.password || url.search || url.hash) return undefined;
  // `search` and `hash` are empty for a bare `?` or `#` too.
  if (value.includes('?') || value.includes('#')) return undefined;
  return url;
}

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
