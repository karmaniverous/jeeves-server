/**
 * `@karmaniverous/jeeves-server-claude`: `generate()`, which builds an instance's Claude plugin and `jeeves-skills` as byte-reproducible zips, `generateAdmin()`, which builds `jeeves-admin` around the host's jeeves-tools, and the readers that gather its file inputs from disk.
 *
 * @packageDocumentation
 */

export {
  packageRoot,
  readPackageFiles,
  readToolsFiles,
  readTree,
} from './files.js';
export { MAX_UPLOAD_BYTES, MAX_UPLOAD_FILES } from './generate/archive.js';
export type { GeneratedPlugin } from './generate/build.js';
export { GenerateError, type GenerateErrorCode } from './generate/errors.js';
export { generate, type GenerateResult } from './generate/generate.js';
export {
  generateAdmin,
  type GenerateAdminResult,
  type GeneratedTools,
} from './generate/generateAdmin.js';
export {
  type GenerateAdminInputs,
  generateAdminInputsSchema,
  type GenerateInputs,
  generateInputsSchema,
  type ServerFeatures,
} from './generate/inputs.js';
export type { FileTree } from './generate/tree.js';
