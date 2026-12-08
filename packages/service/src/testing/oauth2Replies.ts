/**
 * What an OAuth error reply says, for the authorization server's tests (spec 3.19 §6.5): its status, caching and RFC 6749 body, and the reply each error code should be. Test-only.
 *
 * @packageDocumentation
 */

/** What an error reply says: status, caching and the RFC 6749 body. */
export const oauthErrorOf = (res: {
  statusCode: number;
  headers: Record<string, unknown>;
  json: () => unknown;
}) => {
  const body = res.json() as Record<string, unknown>;
  return {
    status: res.statusCode,
    cache: res.headers['cache-control'],
    error: body['error'],
    described: typeof body['error_description'] === 'string',
    keys: Object.keys(body).sort(),
  };
};

/** The RFC 6749 error reply of a code. */
export const oauthFailure = (error: string) => ({
  status: 400,
  cache: 'no-store',
  error,
  described: true,
  keys: ['error', 'error_description'],
});
