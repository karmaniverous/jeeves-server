/**
 * Browser-safe entry point of jeeves-server-core (`@karmaniverous/jeeves-server-core/catalog`): the endpoint catalog, its request and response schemas and the error codes. Imports only `zod` and `@karmaniverous/jeeves/catalog`, never Node built-ins, so the SDK and the web client can bundle it.
 *
 * @packageDocumentation
 */

export {
  SERVER_ERROR_CODES,
  SERVER_ERROR_STATUS,
  type ServerErrorCode,
} from '../errors.js';
export {
  ACCESS_CHECK_MAX,
  accessAnswerSchema,
  accessCheckSchema,
} from './accessLevelSchemas.js';
export {
  breadcrumbSchema,
  BROWSE_LIMIT_MAX,
  BROWSE_ORDERS,
  BROWSE_SORTS,
  type BrowseListingQuery,
  browseListingQuerySchema,
  browseOrderSchema,
  browseResponseSchema,
  browseSortSchema,
  directoryEntrySchema,
  directoryListingSchema,
  driveSchema,
  drivesResponseSchema,
  fileMetadataSchema,
  normalBrowseType,
} from './browseSchemas.js';
export {
  claudeDashboardResponseSchema,
  claudeMarketplaceResponseSchema,
  claudeStatusSchema,
} from './claudeEntries.js';
export {
  type ConfigNotLoaded,
  configNotLoadedSchema,
  exportCacheClearResponseSchema,
  exportLinkSchema,
  fileContentQuerySchema,
  fileContentResponseSchema,
  fileWriteBodySchema,
  fileWriteResponseSchema,
  headingSchema,
  linkInfoResponseSchema,
  okResponseSchema,
} from './contentSchemas.js';
export {
  RENDER_DIAGRAM_BODY_LIMIT,
  renderDiagramBodySchema,
} from './diagramSchemas.js';
export { entryNameProblem } from './entryName.js';
export {
  eventLinkBodySchema,
  eventLinkResponseSchema,
  eventLogEntrySchema,
  type OperationLogEntry,
  operationLogEntrySchema,
  receiveEventResponseSchema,
} from './eventEntries.js';
export {
  FILE_EDIT_BODY_LIMIT,
  FILE_EDIT_DIFF_MAX_BYTES,
  FILE_EDIT_MAX_EDITS,
  type FileEditBody,
  fileEditBodySchema,
  type FileEditEdit,
  fileEditEditSchema,
  fileEditResponseSchema,
} from './fileEditSchemas.js';
export {
  FILE_MUTATION_ACTIONS,
  FILE_MUTATION_REQUIRED_FIELDS,
  type FileMutateBody,
  fileMutateBodySchema,
  fileMutateResponseSchema,
} from './fileMutateSchema.js';
export {
  directoryCreateResponseSchema,
  FILE_CREATE_BODY_LIMIT,
  FILE_UPLOAD_BODY_LIMIT,
  FILE_UPLOAD_CONTENT_TYPE,
  fileCreateBodySchema,
  fileCreateResponseSchema,
  pathCopyBodySchema,
  pathCopyResponseSchema,
  pathDeleteBodySchema,
  pathDeleteResponseSchema,
  pathMoveBodySchema,
  pathMoveResponseSchema,
  type PathOperationPreview,
  pathOperationPreviewSchema,
  pathRenameBodySchema,
  pathRenameResponseSchema,
} from './fileOperationSchemas.js';
export {
  GRANT_ENTRIES,
  grantRevokeParamsSchema,
  grantRevokeResponseSchema,
} from './grantEntries.js';
export {
  type Grant,
  grantIdSchema,
  grantSchema,
  type GrantSummary,
  grantSummarySchema,
  type IdentityKind,
  identityKindSchema,
  type Permission,
  PERMISSION_WORDS,
  permissionIncludes,
  PERMISSIONS,
  permissionSchema,
  type ResourceId,
  resourceIdSchema,
  RESOURCES,
} from './grantSchemas.js';
export { CONFIG_LIMIT_CEILINGS, CONFIG_LIMIT_DEFAULTS } from './limits.js';
export {
  mcpKeyIssuedResponseSchema,
  mcpKeyResponseSchema,
} from './mcpKeyEntries.js';
export {
  oauthCredentialQuerySchema,
  oauthStartBodySchema,
  oauthStartResponseSchema,
  oauthStatusResponseSchema,
  oauthTokenQuerySchema,
  oauthTokenResponseSchema,
} from './oauthEntries.js';
export { permissionOf } from './permissionOf.js';
export {
  downloadLinkResponseSchema,
  fileContentLinkSchema,
  fileContentMatchSchema,
  fileContentReadingQuerySchema,
  FIND_MAX_CHARS,
  FIND_MAX_MATCHES,
  FIND_TEXT_MAX_CHARS,
} from './readingSchemas.js';
export {
  MAX_RECORD_BODY_BYTES,
  RECORD_CLIENT_NAME,
  type RecordBody,
  recordBodySchema,
  type RecordResponse,
  recordResponseSchema,
} from './recordSchemas.js';
export { shareQuerySchema } from './route.js';
export {
  SERVER_CATALOG,
  type ServerCatalog,
  type ServerEntry,
  type ServerEntryName,
  type ServerHealth,
  type ServerInput,
  type ServerResponse,
} from './serverCatalog.js';
export {
  revokeSessionsBodySchema,
  revokeSessionsResponseSchema,
  revokeSessionsTargetSchema,
} from './sessionEntries.js';
export {
  linkResponseSchema,
  resolvePathResponseSchema,
  rotateKeyResponseSchema,
  shareBodySchema,
  shareForBodySchema,
  shareForResponseSchema,
  shareResponseSchema,
} from './sharingEntries.js';
export {
  eventQueueHealthSchema,
  serverHealthSchema,
  serviceProbeSchema,
} from './statusSchemas.js';
export {
  componentStateSchema,
  componentStatusSchema,
  SYSTEM_COMPONENTS,
  systemStatusResponseSchema,
} from './systemEntries.js';
export {
  type SharingBody,
  sharingBodySchema,
  type SharingResponse,
  sharingResponseSchema,
  type SharingSettings,
  sharingSettingsSchema,
  type SharingState,
  sharingStateSchema,
  type TranscriptBody,
  transcriptBodySchema,
  type TranscriptPass,
  transcriptPassBodySchema,
  transcriptPassResponseSchema,
  type TranscriptResponse,
  transcriptResponseSchema,
  type TranscriptSettingBody,
  transcriptSettingBodySchema,
} from './transcriptSchemas.js';
export {
  fileUploadCreatedSchema,
  fileUploadQuerySchema,
  fileUploadReplacedSchema,
  fileUploadResponseSchema,
  type UploadLinkBody,
  uploadLinkBodySchema,
  type UploadLinkMode,
  uploadLinkModeSchema,
  uploadLinkResponseSchema,
} from './uploadSchemas.js';
export {
  authStatusQuerySchema,
  authStatusResponseSchema,
  healthResponseSchema,
  insiderKeyResponseSchema,
  pathKeyResponseSchema,
  searchBodySchema,
  searchResponseSchema,
  searchResultSchema,
  sendMagicLinkBodySchema,
  sendMagicLinkResponseSchema,
} from './utilitySchemas.js';
