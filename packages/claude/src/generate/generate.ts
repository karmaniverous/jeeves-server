/**
 * `generate()`: the instance's plugin and `jeeves-skills` as byte-reproducible zips with their sha256 and versions, from the package's files, the host's general skills and the instance's config (Claude plugin spec §4.2, §4.13). Pure: no I/O.
 *
 * @packageDocumentation
 */

import { SKILLS_PLUGIN } from '../contracts/common.js';
import type { InstanceFile } from '../contracts/instanceFile.js';
import {
  buildPlugin,
  type GeneratedPlugin,
  packageFile,
  supportedRange,
} from './build.js';
import {
  type GenerateInputs,
  generateInputsSchema,
  instanceUrl,
  parseInputs,
  type ServerFeatures,
} from './inputs.js';
import {
  ICON,
  type InstanceFacts,
  instanceFile,
  instanceManifest,
  mcpConfig,
  skillsManifest,
} from './manifest.js';
import { pluginNameFromHost } from './names.js';
import { collectSkills } from './skills.js';
import { jsonFile, subtree, text, utf8 } from './tree.js';

/** What `generate()` returns. */
export interface GenerateResult {
  /** The instance's plugin, `jeeves-<instance>`. */
  plugin: GeneratedPlugin;
  /** `jeeves-skills`, the same from every instance on the same versions. */
  skills: GeneratedPlugin;
  /** The hooks' instance file written into the plugin. */
  instance: InstanceFile;
}

/** The instance plugin's hooks, which name the plugin's own connector. */
const HOOKS_FILE = 'hooks/hooks.json';

/**
 * Generates both plugins. Same inputs, same bytes.
 *
 * @param inputs - The package's files and version, the host's general
 *   skills, and the instance's config.
 * @param server - What the server can do.
 * @returns Both plugins and the instance file.
 * @throws GenerateError when it refuses: no `publicUrl`, a duplicate skill,
 *   a plugin over claude.ai's limits, a missing package file or bad inputs.
 */
export const generate = (
  inputs: GenerateInputs,
  server: ServerFeatures = {},
): GenerateResult => {
  const parsed = parseInputs(generateInputsSchema, inputs);
  const { publicUrl, publicHost } = instanceUrl(parsed.publicUrl);
  const files = parsed.packageFiles;
  const facts: InstanceFacts = {
    plugin: pluginNameFromHost(publicHost),
    publicUrl,
    publicHost,
    brandingName: parsed.brandingName,
    description: parsed.description,
    serverRange: supportedRange(files, 'jeevesServer'),
    ...(parsed.privacyPolicyUrl === undefined
      ? {}
      : { privacyPolicyUrl: parsed.privacyPolicyUrl }),
  };
  const icon = packageFile(files, `assets/${ICON}`);
  const instance = instanceFile(facts, server);

  const plugin = buildPlugin(
    facts.plugin,
    parsed.packageVersion,
    {
      ...subtree(files, 'plugin/instance'),
      [ICON]: icon,
      '.mcp.json': jsonFile(mcpConfig(facts)),
      'hooks/instance.json': jsonFile(instance),
      [HOOKS_FILE]: utf8(
        text(packageFile(files, `plugin/instance/${HOOKS_FILE}`)).replaceAll(
          '{{plugin}}',
          facts.plugin,
        ),
      ),
    },
    (version) => instanceManifest(facts, version),
  );
  const skills = buildPlugin(
    SKILLS_PLUGIN,
    parsed.packageVersion,
    {
      ...subtree(files, 'plugin/jeeves-skills'),
      [ICON]: icon,
      ...collectSkills(subtree(files, 'skills'), parsed.generalSkills),
    },
    skillsManifest,
  );
  return { plugin, skills, instance };
};
