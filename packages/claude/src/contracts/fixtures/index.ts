/**
 * Shared fixtures for the Claude plugin's contracts: for each shape, `valid` examples its schema accepts and `invalid` ones it refuses, so the plugin, jeeves-server and jeeves-scripts-core test against the same data.
 *
 * @packageDocumentation
 */

export { filedEnvelope } from './envelope.js';
export { adminInstanceFile, instanceFile } from './instanceFile.js';
export { passAnswer, passRequest } from './pass.js';
export { claudeStatus, marketplaceFile as marketplace } from './plugin.js';
export {
  recordAnswer,
  recordEventFile as recordEvent,
  recordInput,
} from './record.js';
export { eventAnswer, transcriptChunk } from './session.js';
export { sessionSharing } from './sessionSharing.js';
export { sharingAnswer, sharingInput } from './sharing.js';
export { stateFile } from './stateFile.js';
export { stdinEvent } from './stdinEvent.js';
export { transcriptBatch } from './transcriptBatch.js';
export * as values from './values.js';
