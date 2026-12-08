/**
 * The OAuth 2.1 protocol module of jeeves-server's authorization server: schemas, pure checks, the CIMD fetch, request parsers and reply helpers, deciding nothing.
 *
 * Imports nothing from the rest of the service (Decision 140; a test enforces
 * it). Who the user is, which clients are trusted, what consent offers, how
 * tokens are issued and how long grants live are decided by the code that
 * calls it. Spec §8.2 lists the exports.
 *
 * @packageDocumentation
 */

export { matchesAllowList } from './allowList.js';
export {
  type AuthorizeParseOptions,
  type AuthorizeParseResult,
  type AuthorizeRequest,
  authorizeRequestSchema,
  parseAuthorizeRequest,
} from './authorizeRequest.js';
export {
  bearerChallenge,
  type BearerChallengeInput,
} from './bearerChallenge.js';
export {
  type ClientMetadataCache,
  createClientMetadataCache,
} from './clientMetadataCache.js';
export {
  type ClientMetadataRefusal,
  type ClientMetadataResult,
  fetchClientMetadata,
  type FetchClientMetadataOptions,
} from './clientMetadataFetch.js';
export type { FetchLike } from './httpsFetch.js';
export {
  type OAuthMetadataRoutesOptions,
  registerOAuthMetadataRoutes,
} from './metadataRoutes.js';
export { verifyPkceS256 } from './pkce.js';
export { isLoopbackRedirect, matchRedirectUri } from './redirectUri.js';
export { oauthErrorReply, tokenReply } from './replies.js';
export { oauthError } from './requestParams.js';
export {
  parseRevokeRequest,
  type RevokeParseResult,
  type RevokeRequest,
  revokeRequestSchema,
} from './revokeRequest.js';
export {
  type AuthorizationServerMetadata,
  authorizationServerMetadataSchema,
  type ClientMetadata,
  clientMetadataSchema,
  type OAuthErrorBody,
  type OAuthErrorCode,
  oauthErrorSchema,
  type ProtectedResourceMetadata,
  protectedResourceMetadataSchema,
  type TokenResponse,
  tokenResponseSchema,
} from './schemas.js';
export {
  parseTokenRequest,
  type TokenParseResult,
  type TokenRequest,
  tokenRequestSchema,
} from './tokenRequest.js';
export { type WellKnownKind, wellKnownUrl } from './wellKnown.js';
