/**
 * Form bodies for the authorization server's `POST` routes (spec 3.19 §6.5; Anthropic's connector page: the token endpoint must accept `application/x-www-form-urlencoded`): a scope's only body parser reads a form into a record (a repeated name into a list, as the protocol module's parsers expect), and any other body is read as nothing, so a route answers it with its own error rather than Fastify's 415 or JSON error. Registers parsers on a scope; pure otherwise.
 *
 * @packageDocumentation
 */

import type { FastifyInstance, FastifyRequest } from 'fastify';

/** The form content type. */
const FORM = 'application/x-www-form-urlencoded';

/** The largest body these routes read (bytes). */
export const FORM_BODY_LIMIT = 16 * 1024;

/**
 * Read a form body into a record: one string per name, or a list of the
 * values of a name sent more than once.
 *
 * @param body - The raw body.
 * @returns The record.
 */
export function parseForm(body: string): Record<string, string | string[]> {
  const values = new Map<string, string[]>();
  for (const [name, value] of new URLSearchParams(body))
    values.set(name, [...(values.get(name) ?? []), value]);
  return Object.fromEntries(
    [...values].map(([name, list]) => [
      name,
      list.length === 1 ? list[0] : list,
    ]),
  );
}

/**
 * Whether a request's body is form-encoded (parameters ignored).
 *
 * @param request - The request.
 * @returns Whether it is.
 */
export function isFormEncoded(request: FastifyRequest): boolean {
  const type = request.headers['content-type'];
  return (
    typeof type === 'string' && type.split(';')[0].trim().toLowerCase() === FORM
  );
}

/**
 * Make a scope read form bodies and nothing else: a form into a record,
 * any other body (JSON included) as undefined.
 *
 * @param scope - The routes' scope (encapsulated).
 */
export function acceptFormBodies(scope: FastifyInstance): void {
  scope.removeAllContentTypeParsers();
  scope.addContentTypeParser(
    FORM,
    { parseAs: 'string', bodyLimit: FORM_BODY_LIMIT },
    (_request, body, done) => {
      done(null, parseForm(body as string));
    },
  );
  scope.addContentTypeParser(
    '*',
    { parseAs: 'string', bodyLimit: FORM_BODY_LIMIT },
    (_request, _body, done) => {
      done(null, undefined);
    },
  );
}
