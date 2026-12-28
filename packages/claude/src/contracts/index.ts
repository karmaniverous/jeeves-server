/**
 * The contracts of the Claude plugin (Claude plugin spec §4.13): Zod schemas for every shape the plugin's hooks and skills, jeeves-server and jeeves-scripts-core's drain must agree on. Imports `zod` alone.
 *
 * @packageDocumentation
 */

export {
  DRAIN_ROUTES,
  type EventAnswer,
  eventAnswerSchema,
  isTranscriptAck,
} from './acknowledgement.js';
export { type ClaudeStatus, claudeStatusSchema } from './claudeStatus.js';
export {
  ADMIN_PLUGIN,
  type Client,
  clientSchema,
  type CopiedClient,
  copiedClientSchema,
  instancePluginNameSchema,
  isoMillisSchema,
  keyViaSchema,
  type PluginName,
  pluginNameSchema,
  SKILLS_PLUGIN,
} from './common.js';
export {
  type Conversation,
  conversationOf,
  type LeftOut,
} from './conversation.js';
export { type FiledEnvelope, filedEnvelopeSchema } from './envelope.js';
export { type Identity, identitySchema } from './identity.js';
export {
  type AdminInstanceFile,
  adminInstanceFileSchema,
  type InstanceFile,
  instanceFileSchema,
} from './instanceFile.js';
export {
  archiveSourceSchema,
  type Marketplace,
  type MarketplaceEntry,
  marketplaceEntrySchema,
  marketplaceSchema,
} from './marketplace.js';
export {
  type Pass,
  PASS_HEADER,
  PASS_PATH,
  type PassRequest,
  passRequestSchema,
  passSchema,
} from './pass.js';
export { READ_TOOLS } from './readTools.js';
export {
  MAX_RECORD_BODY_BYTES,
  RECORD_TYPE,
  type RecordAnswer,
  recordAnswerSchema,
  type RecordEvent,
  recordEventSchema,
  type RecordInput,
  recordInputSchema,
} from './record.js';
export {
  type SessionSharing,
  sessionSharingSchema,
  type SharingInstance,
  sharingInstanceSchema,
} from './sessionSharing.js';
export {
  SHARING_TOOL,
  type SharingAnswer,
  sharingAnswerSchema,
  type SharingInput,
  sharingInputSchema,
  type SharingState,
  sharingStateSchema,
} from './sharing.js';
export { type StateFile, stateFileSchema } from './stateFile.js';
export {
  recordStdinSchema,
  type StdinEvent,
  stdinEventSchema,
  transcriptStdinSchema,
} from './stdinEvent.js';
export {
  type BatchMessage,
  TRANSCRIPT_TOOL,
  type TranscriptBatch,
  transcriptBatchSchema,
  transcriptStoredSchema,
} from './transcriptBatch.js';
export {
  MAX_CHUNK_BYTES,
  TRANSCRIPT_TYPE,
  type TranscriptChunk,
  transcriptChunkSchema,
} from './transcriptChunk.js';
