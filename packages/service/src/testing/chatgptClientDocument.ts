/**
 * ChatGPT's Client ID Metadata Document exactly as `https://chatgpt.com/oauth/client.json` served it on 2026-12-08 (spec 3.19 §11, row S2r): it names `private_key_jwt` and lists `none` among its methods (Decision 161). Test-only.
 *
 * @packageDocumentation
 */

/** ChatGPT's `client_id`. */
export const CHATGPT_CLIENT_ID = 'https://chatgpt.com/oauth/client.json';

/** ChatGPT's redirect URI. */
export const CHATGPT_REDIRECT_URI =
  'https://chatgpt.com/connector_platform_oauth_redirect';

/** The document, as fetched. */
export const CHATGPT_CLIENT_DOCUMENT = {
  client_id: CHATGPT_CLIENT_ID,
  client_uri: 'https://chatgpt.com/',
  redirect_uris: [CHATGPT_REDIRECT_URI],
  token_endpoint_auth_method: 'private_key_jwt',
  token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
  grant_types: [
    'authorization_code',
    'refresh_token',
    'urn:ietf:params:oauth:grant-type:jwt-bearer',
  ],
  response_types: ['code'],
  client_name: 'ChatGPT',
  logo_uri: 'https://persistent.oaistatic.com/sonic/misc/openai-logo.png',
  token_endpoint_auth_signing_alg: 'RS256',
  jwks_uri: 'https://chatgpt.com/oauth/jwks.json',
} as const;
