/**
 * Response headers for files a browser could run script in (Decision 51):
 * HTML, XHTML, SVG and XML served inline on the server's origin get
 * `Content-Security-Policy: sandbox` (a unique opaque origin: no script,
 * no same-origin access, no forms) and `X-Content-Type-Options: nosniff`,
 * so they still display but can't act as the viewer; under a path the
 * operator trusts (`raw.trustedPaths`, Decision 187), `raw` drops only the
 * sandbox. Pure.
 *
 * @packageDocumentation
 */

/** Media types a browser renders as an active document. */
const ACTIVE_TYPES: ReadonlySet<string> = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'text/xml',
  'application/xml',
]);

/** `X-Content-Type-Options: nosniff`: the declared type is the only one. */
export const NOSNIFF = { 'x-content-type-options': 'nosniff' } as const;

/**
 * Whether a content type is an active document type.
 *
 * @param contentType - A `Content-Type` value (parameters ignored).
 * @returns `true` for HTML, XHTML, SVG and XML.
 */
export function isActiveType(contentType: string): boolean {
  const mediaType = contentType.split(';')[0].trim().toLowerCase();
  return ACTIVE_TYPES.has(mediaType);
}

/**
 * The headers that sandbox a response of this type: the one rule every
 * route that serves active content follows (Decisions 51, 187).
 *
 * @param contentType - The response's `Content-Type`.
 * @param trusted - The file is under a trusted path (`raw` only,
 *   `services/rawTrust.ts`); the diagram routes never pass it.
 * @returns For an active type, `nosniff` and, unless trusted,
 *   `Content-Security-Policy: sandbox`; none otherwise.
 */
export function sandboxHeaders(
  contentType: string,
  trusted = false,
): Record<string, string> {
  if (!isActiveType(contentType)) return {};
  return trusted
    ? { ...NOSNIFF }
    : { ...NOSNIFF, 'content-security-policy': 'sandbox' };
}
