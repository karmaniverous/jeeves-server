/**
 * `wellKnownUrl`: the RFC 8414 or RFC 9728 metadata URL of an issuer or a resource, inserting `/.well-known/<kind>` between the origin and the path.
 *
 * Pure. For the resource `https://host/mcp` it gives
 * `https://host/.well-known/oauth-protected-resource/mcp`, as the MCP SDK's
 * `getOAuthProtectedResourceMetadataUrl` does (a test pins the two equal); for
 * the issuer `https://host` it gives `https://host/.well-known/oauth-authorization-server`.
 *
 * @packageDocumentation
 */

/** The two metadata documents. */
export type WellKnownKind =
  'oauth-authorization-server' | 'oauth-protected-resource';

/**
 * The metadata URL for an issuer or a resource.
 *
 * @param issuerOrResource - The issuer (an origin) or the resource URL. Its
 *   fragment is dropped and its query kept, as the MCP SDK does.
 * @param kind - Which document.
 * @returns The absolute URL of the document.
 */
export function wellKnownUrl(
  issuerOrResource: string | URL,
  kind: WellKnownKind,
): string {
  const url = new URL(issuerOrResource);
  const path = url.pathname.replace(/\/$/, '');
  url.pathname = `/.well-known/${kind}${path}`;
  url.hash = '';
  return url.href;
}
