/**
 * jeeves-server-core's main entry: the endpoint catalog with its schemas and error codes (also on the browser-safe `./catalog` sub-path), the OpenAPI document, the config schema, URL-key helpers and the Node-only link-key functions.
 *
 * @packageDocumentation
 */

export * from './catalog/index.js';
export {
  authorizationServerSchema,
  clientAllowEntrySchema,
  staticClientSchema,
} from './configAuthorizationServer.js';
export {
  CLAUDE_DESCRIPTION_MAX,
  type ClaudeConfig,
  claudeConfigSchema,
} from './configClaude.js';
export {
  type ConsumerConfigs,
  type ConsumerKey,
  consumerKeys,
  consumersSchema,
  isKeySeed,
} from './configConsumers.js';
export {
  DEPRECATED_CONFIG_PROPS,
  DEPRECATED_CONFIG_REASONS,
} from './configDeprecated.js';
export {
  type DeprecatedConfigHandler,
  jeevesConfigFileSchema,
  prepareConfigFile,
} from './configFile.js';
export {
  browseConfigSchema,
  diagramsConfigSchema,
  filesConfigSchema,
  mcpConfigSchema,
} from './configLimitsSchemas.js';
export {
  absolutePathSchema,
  isAbsolutePath,
  PRINT_PAPER_FORMATS,
  PRINT_STYLE_NAME,
  type PrintPageConfig,
  printPageSchema,
  type PrintStyleConfig,
  printStyleSchema,
  printStylesSchema,
} from './configPrintStyles.js';
export {
  computeDeepShareKey,
  computeInsiderKey,
  computeMcpKey,
  computeOutsiderKeyWithExpiry,
  computePathKey,
  type DeepShareParams,
  MCP_KEY_LABEL,
  timingSafeEqual,
} from './crypto.js';
export { parsePlainHttpsUrl } from './httpsUrl.js';
export {
  KNOWN_CLIENTS,
  type KnownClient,
  knownClientSchema,
} from './knownClients.js';
export { SERVER_OPENAPI_DOCUMENT } from './openapi.js';
export {
  type AuthMode,
  authModeSchema,
  authSchema,
  type Branding,
  brandingSchema,
  DEFAULT_BRANDING,
  emailAuthSchema,
  eventConfigSchema,
  googleAuthSchema,
  insiderEntrySchema,
  isScopeName,
  type JeevesConfig,
  jeevesConfigSchema,
  keyEntrySchema,
  type LoggingConfig,
  loggingConfigSchema,
  oauthProviderSchema,
  oauthSchema,
  type RawConfig,
  rawConfigSchema,
  type ScopeEntry,
  scopeEntrySchema,
  scopesObjectSchema,
  scopesSchema,
  themeOverridesSchema,
} from './schema.js';
export type {
  AuthStatusResponse,
  DriveEntry,
  ExportCacheClearResponse,
  ExportLink,
  FileMutationAction,
  LinkInfoResponse,
  OAuthStartRequest,
  OAuthStartResponse,
  RotateKeyResponse,
  ShareForRequest,
  ShareForResponse,
  ShareRequest,
  ShareResponse,
} from './types.js';
export { getUrlKey, LEGACY_URL_KEY_PARAM, URL_KEY_PARAM } from './urlKey.js';
