/**
 * `generateAdmin()`: the `jeeves-admin` plugin, which carries the host's jeeves-tools as an npm package file with its operator skills and the hooks that install and guard it (server spec 3.22 Design 2, 10). Separate from `generate()`, so that a fault here can't stop the instance's own two plugins. Pure: no I/O.
 *
 * @packageDocumentation
 */

import { ADMIN_PLUGIN } from '../contracts/common.js';
import {
  buildPlugin,
  type GeneratedPlugin,
  packageFile,
  supportedRange,
} from './build.js';
import {
  type GenerateAdminInputs,
  generateAdminInputsSchema,
  instanceUrl,
  parseInputs,
} from './inputs.js';
import {
  type AdminFacts,
  adminInstanceFile,
  adminManifest,
  ICON,
} from './manifest.js';
import { packTgz } from './tgz.js';
import { toolsManifest, toolsSkills } from './tools.js';
import { jsonFile, prefixed, subtree } from './tree.js';

/** jeeves-tools as `jeeves-admin` carries it. */
export interface GeneratedTools {
  /** The npm package file, the same bytes as the one in the plugin's zip. */
  tgz: Uint8Array;
  /** Its name, `jeeves-tools-<version>.tgz`. */
  file: string;
  /** jeeves-tools' version. */
  version: string;
  /** The version of its operator policies, when its package says one. */
  policyVersion?: number;
}

/** What `generateAdmin()` returns. */
export interface GenerateAdminResult {
  /** `jeeves-admin`, versioned `<jeeves-tools version>+<hash 8>`. */
  plugin: GeneratedPlugin;
  /** The jeeves-tools it carries. */
  tools: GeneratedTools;
}

/**
 * Generates `jeeves-admin`. Same inputs, same bytes.
 *
 * @param inputs - This package's files, the installed jeeves-tools' files,
 *   and the instance's URL and name.
 * @returns The plugin and the package file it carries.
 * @throws GenerateError when it refuses: no `publicUrl`, files that aren't a
 *   built jeeves-tools, a version outside the supported range, a plugin over
 *   claude.ai's limits, a missing package file or bad inputs.
 */
export const generateAdmin = (
  inputs: GenerateAdminInputs,
): GenerateAdminResult => {
  const parsed = parseInputs(generateAdminInputsSchema, inputs);
  const { packageFiles: files, toolsFiles, brandingName } = parsed;
  const url = instanceUrl(parsed.publicUrl);
  const manifest = toolsManifest(
    toolsFiles,
    supportedRange(files, 'jeevesTools'),
  );
  const file = `jeeves-tools-${manifest.version}.tgz`;
  const tgz = packTgz(toolsFiles);
  const facts: AdminFacts = {
    ...url,
    brandingName,
    tools: { ...manifest, file },
  };
  const plugin = buildPlugin(
    ADMIN_PLUGIN,
    manifest.version,
    {
      ...subtree(files, 'plugin/jeeves-admin'),
      [ICON]: packageFile(files, `assets/${ICON}`),
      ...prefixed(toolsSkills(toolsFiles), 'skills'),
      [`tools/${file}`]: tgz,
      'hooks/instance.json': jsonFile(adminInstanceFile(facts)),
    },
    (version) => adminManifest(facts, version),
  );
  return { plugin, tools: { tgz, file, ...manifest } };
};
