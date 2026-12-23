/**
 * The OAuth entries of the server catalog: start an authorization code flow, check stored credentials and get an access token. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { access, INSIDER_ONLY, route } from './route.js';

/** `oauthStart` body. */
export const oauthStartBodySchema = z.object({
  /** Provider name (a configured provider supplies the defaults). */
  provider: z.string().describe('Provider name.'),
  /** Account name the credential is stored under. */
  account: z.string().describe('Account name.'),
  /** Authorization endpoint (default: the configured provider's). */
  authUrl: z.string().optional().describe('Authorization endpoint URL.'),
  /** Token endpoint (default: the configured provider's). */
  tokenUrl: z.string().optional().describe('Token endpoint URL.'),
  /** Client id. */
  clientId: z.string().describe('OAuth client id.'),
  /** Client secret. */
  clientSecret: z.string().describe('OAuth client secret.'),
  /** Scopes (default: the configured provider's). */
  scopes: z.array(z.string()).optional().describe('Scopes to request.'),
  /** Use PKCE (default: the configured provider's, else false). */
  pkce: z.boolean().optional().describe('Use PKCE.'),
  /** Origin of the redirect URI (default: the configured public URL). */
  origin: z
    .string()
    .optional()
    .describe('Origin for the redirect URI (default: the public URL).'),
});

/** `oauthStart` response. */
export const oauthStartResponseSchema = z.object({
  /** URL to open in a browser. */
  authUrl: z.string(),
  /** The flow's state value. */
  state: z.string(),
});

/** `oauthStatus` and `oauthToken` query. */
export const oauthCredentialQuerySchema = z.object({
  /** Provider name. */
  provider: z.string().describe('Provider name.'),
  /** Account name. */
  account: z.string().describe('Account name.'),
});

/** `oauthStatus` response. */
export const oauthStatusResponseSchema = z.object({
  /** A credential file exists. */
  exists: z.boolean(),
  /** It has expired (or can't be read). */
  expired: z.boolean(),
  /** Provider asked for. */
  provider: z.string(),
  /** Account asked for. */
  account: z.string(),
});

/** `oauthToken` query: a credential, and whether to refresh it now. */
export const oauthTokenQuerySchema = oauthCredentialQuerySchema.extend({
  /**
   * `true` (or `1`): refresh now, expired or not (say after the provider
   * answered 401), when a refresh token is stored (#275). `false` (or `0`)
   * is the same as leaving it out.
   */
  refresh: z
    .enum(['true', '1', 'false', '0'])
    .optional()
    .describe(
      'true (or 1) to refresh now, expired or not, e.g. after the provider answered 401; needs a stored refresh token. false (or 0), or leaving it out, refreshes only an expired token',
    ),
});

/** `oauthToken` response. */
export const oauthTokenResponseSchema = z.object({
  /** Access token. */
  access_token: z.string(),
  /** Token type (normally `Bearer`). */
  token_type: z.string(),
  /** Seconds until expiry, or null when unknown. */
  expires_in_seconds: z.number().nullable(),
  /**
   * The provider's other token-response fields (Salesforce `instance_url`,
   * `id`, `issued_at`, `signature`), when it sent any: never the access
   * or refresh token, `id_token`, or the expiry and scope above (#275).
   */
  extra: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(
      "The provider's other token-response fields (e.g. Salesforce instance_url), when it sent any",
    ),
});

/** The OAuth entries. */
export const OAUTH_ENTRIES = [
  {
    ...route('oauthStart', 'POST', '/api/oauth/start'),
    /**
     * The client, and any endpoints or scopes the configured provider doesn't
     * supply.
     */
    body: oauthStartBodySchema,
    /**
     * Where to send the user. The credential is stored once they come back to
     * `/oauth/callback`.
     */
    response: oauthStartResponseSchema,
    ...access(INSIDER_ONLY, 'write'),
  },
  {
    ...route('oauthStatus', 'GET', '/api/oauth/status'),
    /** Which stored credential. */
    query: oauthCredentialQuerySchema,
    /**
     * Whether the credential is there and still good. It never refreshes one.
     */
    response: oauthStatusResponseSchema,
    ...access(INSIDER_ONLY, 'read'),
  },
  {
    ...route('oauthToken', 'GET', '/api/oauth/token'),
    /**
     * Which stored credential, and whether to refresh it even if it hasn't
     * expired.
     */
    query: oauthTokenQuerySchema,
    /** A usable access token. The refresh token never leaves the server. */
    response: oauthTokenResponseSchema,
    ...access(INSIDER_ONLY, 'read'),
  },
] as const;
