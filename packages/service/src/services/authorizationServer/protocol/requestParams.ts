/**
 * Shared reading of OAuth request parameters (a query or a form body): single values only, empty values as omitted, and the `scope` and `resource` formats.
 *
 * Pure. RFC 6749 §3.1: a parameter sent without a value is treated as
 * omitted, and none may appear more than once. RFC 6749 §3.3 gives the scope
 * grammar; RFC 8707 §2 the resource's (an absolute URI with no fragment).
 *
 * @packageDocumentation
 */

import type { OAuthErrorBody, OAuthErrorCode } from './schemas.js';

/** The parameters of one request. */
export interface RequestParams {
  /** Each parameter sent once with a non-empty value. */
  values: ReadonlyMap<string, string>;
  /** The names of parameters sent more than once. */
  repeated: readonly string[];
}

/**
 * Build an RFC 6749 error body.
 *
 * @param error - The error code.
 * @param description - Text for a person (printable ASCII, no `"` or `\`).
 * @returns The body.
 */
export function oauthError(
  error: OAuthErrorCode,
  description: string,
): OAuthErrorBody {
  return { error, error_description: description };
}

/**
 * The error text for a repeated parameter. Its name comes from the client,
 * so it is named only when it is a plain identifier: anything else could
 * break the error body's character rules or a redirect.
 *
 * @param name - The parameter's name, as sent.
 * @returns For example `code is repeated`, or `a parameter is repeated`.
 */
export function repeatedParam(name: string): string {
  return /^[A-Za-z0-9_.-]{1,64}$/.test(name)
    ? `${name} is repeated`
    : 'a parameter is repeated';
}

/**
 * Read a parsed query or form body into single values.
 *
 * @param input - What Fastify parsed (`request.query` or `request.body`).
 * @returns The parameters, or `undefined` when the input isn't a record of
 *   strings (or lists of strings, for repeated parameters).
 */
export function readParams(input: unknown): RequestParams | undefined {
  if (typeof input !== 'object' || input === null || Array.isArray(input))
    return undefined;
  const values = new Map<string, string>();
  const repeated: string[] = [];
  for (const [name, raw] of Object.entries(input)) {
    const list: unknown[] = Array.isArray(raw) ? raw : [raw];
    if (!list.every((v) => typeof v === 'string' || v === undefined))
      return undefined;
    const sent = list.filter((v): v is string => v !== undefined && v !== '');
    if (sent.length > 1) repeated.push(name);
    else if (sent.length === 1) values.set(name, sent[0]);
  }
  return { values, repeated };
}

/** RFC 6749 §3.3 scope-token: printable ASCII without space, `"` or `\`. */
const SCOPE_TOKEN = /^[\x21\x23-\x5B\x5D-\x7E]+$/;

/**
 * Parse a `scope` value into its distinct tokens.
 *
 * @param value - The `scope` parameter, if sent.
 * @param supported - When given, every token must be one of these.
 * @returns The tokens, in the order sent, or an `invalid_scope` error.
 */
export function parseScope(
  value: string | undefined,
  supported?: readonly string[],
): string[] | OAuthErrorBody {
  if (value === undefined) return [];
  const tokens = value.split(' ');
  if (!tokens.every((t) => SCOPE_TOKEN.test(t)))
    return oauthError('invalid_scope', 'scope is malformed');
  const unknown = supported && tokens.find((t) => !supported.includes(t));
  if (unknown)
    return oauthError('invalid_scope', `unsupported scope: ${unknown}`);
  return [...new Set(tokens)];
}

/**
 * Check a `resource` value (RFC 8707 §2).
 *
 * @param params - The request's parameters.
 * @returns The resource (or `undefined` when omitted), or an `invalid_target`
 *   error when it is repeated, not an absolute URI, or has a fragment.
 */
export function parseResource(
  params: RequestParams,
): string | undefined | OAuthErrorBody {
  if (params.repeated.includes('resource'))
    return oauthError('invalid_target', 'one resource per request');
  const value = params.values.get('resource');
  if (value === undefined) return undefined;
  if (!URL.canParse(value) || value.includes('#'))
    return oauthError(
      'invalid_target',
      'resource must be an absolute URI with no fragment',
    );
  return value;
}

/**
 * Whether a parse step gave an error body rather than a value.
 *
 * @param value - The step's result.
 * @returns Whether it is an error.
 */
export function isOAuthError(value: unknown): value is OAuthErrorBody {
  return typeof value === 'object' && value !== null && 'error' in value;
}
