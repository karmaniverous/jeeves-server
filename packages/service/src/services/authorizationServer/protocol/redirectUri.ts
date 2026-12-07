/**
 * `matchRedirectUri`: whether a requested `redirect_uri` is one the client registered, by exact string match, with RFC 8252 §7.3's loopback port relaxation.
 *
 * Pure. A loopback redirect (`http://127.0.0.1` or `http://[::1]`, as RFC
 * 8252 §7.3 names them) matches when it is the registered URI with only the
 * port changed, because a native client picks its port when it runs. Nothing
 * else is relaxed: no prefix, no case folding, no path normalization.
 *
 * @packageDocumentation
 */

/** The loopback IP literals of RFC 8252 §7.3, as `URL.hostname` writes them. */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', '[::1]']);

/**
 * The registered URI with the requested port, when the relaxation applies.
 *
 * @param requested - The requested redirect URI.
 * @param registered - One registered redirect URI.
 * @returns Whether `requested` is `registered` with only its port changed.
 */
function loopbackPortMatch(requested: string, registered: string): boolean {
  if (!URL.canParse(requested) || !URL.canParse(registered)) return false;
  const want = new URL(registered);
  const got = new URL(requested);
  if (want.protocol !== 'http:' || got.protocol !== 'http:') return false;
  if (!LOOPBACK_HOSTS.has(want.hostname) || want.hostname !== got.hostname)
    return false;
  // The registered URI with the requested port must be exactly the requested
  // string: any other difference (path, query, user info, fragment, spelling)
  // is refused.
  want.port = got.port;
  return want.href === requested;
}

/**
 * Whether a requested redirect URI matches one of the client's registered ones.
 *
 * @param requested - The `redirect_uri` of the authorize request.
 * @param registered - The client's registered redirect URIs.
 * @returns `true` for an exact string match, or a loopback URI that differs
 *   from a registered one only in its port.
 */
export function matchRedirectUri(
  requested: string,
  registered: readonly string[],
): boolean {
  return registered.some(
    (uri) => uri === requested || loopbackPortMatch(requested, uri),
  );
}
