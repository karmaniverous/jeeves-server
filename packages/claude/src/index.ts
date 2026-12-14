/**
 * `@karmaniverous/jeeves-server-claude`: `generate()`, which builds an instance's Claude plugin and `jeeves-skills` as byte-reproducible zips, and the readers that gather its file inputs from disk.
 *
 * @packageDocumentation
 */

export { packageRoot, readPackageFiles, readTree } from './files.js';
export { MAX_UPLOAD_BYTES, MAX_UPLOAD_FILES } from './generate/archive.js';
export { GenerateError, type GenerateErrorCode } from './generate/errors.js';
export {
  generate,
  type GeneratedPlugin,
  type GenerateResult,
} from './generate/generate.js';
export {
  type GenerateInputs,
  generateInputsSchema,
} from './generate/inputs.js';
export type { FileTree } from './generate/tree.js';
