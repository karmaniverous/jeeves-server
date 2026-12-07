/**
 * `bearerChallenge`: the `WWW-Authenticate: Bearer` value a protected resource sends with a 401 (RFC 6750 §3, RFC 9728 §5.1).
 *
 * Pure. It reaches the client through core's existing trust rule: a
 * `defineError` error keeps its `www-authenticate` header. Values are written
 * as quoted strings, so the input is checked to hold no character a quoted
 * string can't carry unescaped.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

/** Characters RFC 6750 §3 allows in `error_description` and `scope`. */
const quotable = /^[\x20-\x21\x23-\x5B\x5D-\x7E]+$/;

/** The input of {@link bearerChallenge}. */
export const bearerChallengeInputSchema = z.strictObject({
  /** The resource's protected-resource metadata URL (RFC 9728). */
  resourceMetadata: z.url().regex(quotable),
  /** RFC 6750 §3.1's error code, when a token was sent. */
  error: z
    .enum(['invalid_request', 'invalid_token', 'insufficient_scope'])
    .optional(),
  /** Text for a person, without `"` or `\`. */
  errorDescription: z.string().regex(quotable).optional(),
  /** The scope the request needs (space-separated). */
  scope: z.string().regex(quotable).optional(),
});

/** The input of {@link bearerChallenge}. */
export type BearerChallengeInput = z.input<typeof bearerChallengeInputSchema>;

/**
 * The `WWW-Authenticate` header value for a 401 from a protected resource.
 *
 * @param input - The metadata URL, and the error when a token was sent.
 * @returns For example
 *   `Bearer resource_metadata="https://host/.well-known/oauth-protected-resource/mcp", error="invalid_token"`.
 * @throws ZodError when a value holds a character a quoted string can't carry.
 */
export function bearerChallenge(input: BearerChallengeInput): string {
  const { resourceMetadata, error, errorDescription, scope } =
    bearerChallengeInputSchema.parse(input);
  const params: [string, string | undefined][] = [
    ['resource_metadata', resourceMetadata],
    ['error', error],
    ['error_description', errorDescription],
    ['scope', scope],
  ];
  return `Bearer ${params
    .filter((param): param is [string, string] => param[1] !== undefined)
    .map(([name, value]) => `${name}="${value}"`)
    .join(', ')}`;
}
