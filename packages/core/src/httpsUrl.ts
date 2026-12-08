/**
 * `parsePlainHttpsUrl`: the one parser of a CIMD `client_id` and of a `clients.allow` entry (spec §7): an `https` URL with no query, fragment or user info. The config schema validates allow entries with it and the service's protocol module matches `client_id`s with it, so an entry config accepts is always one the allow-list can match. Pure and browser-safe.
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
