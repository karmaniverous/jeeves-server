/**
 * `matchRedirectUri`: whether a requested `redirect_uri` is one the client registered, by exact string match, with RFC 8252 §7.3's loopback port relaxation.
 *
 * Pure. A loopback redirect (`http://127.0.0.1` or `http://[::1]`, as RFC
 * 8252 §7.3 names them, and `http://localhost`) matches when it is the
 * registered URI with only the port changed, because a native client picks
 * its port when it runs. `localhost` is relaxed too, though RFC 8252 §8.3
 * discourages it, because key-less Claude Code declares
 * `http://localhost/callback` in its Client ID Metadata Document and
 * redirects to it on an ephemeral port (spec 3.19 row S2a). Nothing else is
 * relaxed: no prefix, no case folding, no path normalization.
 *
 * @packageDocumentation
 */

/**
 * The loopback hosts whose port is relaxed, as `URL.hostname` writes them:
 * RFC 8252 §7.3's IP literals, and `localhost`, which Claude Code uses.
 */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', '[::1]', 'localhost']);

/**
 * Whether a redirect URI goes to this computer: `http` to a loopback host,
 * the URIs whose port is relaxed. A consent page warns of them (the MCP
 * authorization spec: any local program can claim to be such a client).
 *
 * @param uri - A redirect URI.
 * @returns Whether it does.
 */
export function isLoopbackRedirect(uri: string): boolean {
  if (!URL.canParse(uri)) return false;
  const url = new URL(uri);
  return url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname);
}

/**
 * The registered URI with the requested port, when the relaxation applies.
 *
 * @param requested - The requested redirect URI.
 * @param registered - One registered redirect URI.
 * @returns Whether `requested` is `registered` with only its port changed.
 */
function loopbackPortMatch(requested: string, registered: string): boolean {
  if (!URL.canParse(requested)) return false;
  if (!isLoopbackRedirect(registered)) return false;
  const want = new URL(registered);
  const got = new URL(requested);
  if (got.protocol !== 'http:') return false;
  // The registered URI with the requested port must be exactly the requested
  // string: any other difference (host, path, query, user info, fragment,
  // spelling) is refused.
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
