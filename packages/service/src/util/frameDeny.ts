/**
 * Framing refusal for the web UI's own HTML pages (Decision 79): `Content-Security-Policy: frame-ancestors 'none'` and `X-Frame-Options: DENY`, so no other site can show the UI in a frame and lure a click on the Connect page or the key menu. Pure; applied by `app.ts` and `routes/spa.ts`, never to JSON or file routes.
 *
 * @packageDocumentation
 */

import type { FastifyReply, FastifyRequest } from 'fastify';

/** The headers that refuse framing (`X-Frame-Options` for older browsers). */
export const FRAME_DENY_HEADERS = {
  'content-security-policy': "frame-ancestors 'none'",
  'x-frame-options': 'DENY',
} as const;

/**
 * Whether a `Content-Type` value is HTML.
 *
 * @param contentType - The reply's `Content-Type` header, if any.
 * @returns `true` for `text/html` (parameters ignored).
 */
function isHtmlType(contentType: unknown): boolean {
  return (
    typeof contentType === 'string' &&
    contentType.split(';')[0].trim().toLowerCase() === 'text/html'
  );
}

/**
 * An `onSend` hook for a scope of page routes: an HTML reply gets
 * {@link FRAME_DENY_HEADERS}; any other reply (a JSON error from the same
 * route) is left as it is.
 *
 * @param _request - The request.
 * @param reply - The reply.
 * @param payload - The payload, passed through.
 * @returns The payload, unchanged.
 */
export function denyFramingOfPages<T>(
  _request: FastifyRequest,
  reply: FastifyReply,
  payload: T,
): Promise<T> {
  if (isHtmlType(reply.getHeader('content-type')))
    void reply.headers(FRAME_DENY_HEADERS);
  return Promise.resolve(payload);
}
