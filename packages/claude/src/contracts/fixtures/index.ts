/**
 * Shared fixtures for the Claude plugin's contracts: for each shape, `valid` examples its schema accepts and `invalid` ones it refuses, so the plugin, jeeves-server and jeeves-scripts-core test against the same data.
 *
 * @packageDocumentation
 */

export {
  filedEnvelope,
  recordAnswer,
  recordEventFile as recordEvent,
  recordInput,
  stdinEvent,
} from './filing.js';
export {
  claudeStatus,
  instanceFile,
  marketplaceFile as marketplace,
} from './plugin.js';
export { eventAnswer, stateFile, transcriptChunk } from './session.js';
export * as values from './values.js';
