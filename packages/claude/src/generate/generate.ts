/**
 * `generate()`: the instance's plugin and `jeeves-skills` as byte-reproducible zips with their sha256 and versions, from the package's files, the host's general skills and the instance's config (Claude plugin spec §4.2, §4.13). Pure: no I/O.
 *
 * @packageDocumentation
 */

import { SKILLS_PLUGIN } from '../contracts/common.js';
import type { InstanceFile } from '../contracts/instanceFile.js';
import {
  checkUploadLimits,
  pluginVersion,
  sha256,
  zipTree,
} from './archive.js';
import { GenerateError } from './errors.js';
import { type GenerateInputs, instanceUrl, parseInputs } from './inputs.js';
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
import { type FileTree, jsonFile, subtree, text } from './tree.js';

/** One generated plugin. */
export interface GeneratedPlugin {
  /** The plugin's name. */
  name: string;
  /** `<package version>+<hash 8>`. */
  version: string;
  /** The plugin as a zip, the same bytes for the same inputs. */
  zip: Uint8Array;
  /** The zip's SHA-256, lowercase hex, as the marketplace pins it. */
  sha256: string;
}

/** What `generate()` returns. */
export interface GenerateResult {
  /** The instance's plugin, `jeeves-<instance>`. */
  plugin: GeneratedPlugin;
  /** `jeeves-skills`, the same from every instance on the same versions. */
  skills: GeneratedPlugin;
  /** The hooks' instance file written into the plugin. */
  instance: InstanceFile;
}

const MANIFEST = '.claude-plugin/plugin.json';

/**
 * A file the package must carry.
 *
 * @param files - The package's files.
 * @param path - The file's path in the package.
 * @returns Its bytes.
 * @throws GenerateError (`MISSING_PACKAGE_FILE`).
 */
const packageFile = (files: FileTree, path: string): Uint8Array => {
  if (!Object.hasOwn(files, path))
    throw new GenerateError(
      'MISSING_PACKAGE_FILE',
      `The plugin package has no ${path}.`,
    );
  return files[path];
};

/**
 * The package's supported server range, `package.json`'s `jeevesServer`.
 *
 * @param files - The package's files.
 * @returns The range.
 * @throws GenerateError (`MISSING_PACKAGE_FILE`) without one.
 */
const serverRange = (files: FileTree): string => {
  const pkg = JSON.parse(text(packageFile(files, 'package.json'))) as {
    jeevesServer?: unknown;
  };
  if (typeof pkg.jeevesServer !== 'string' || !pkg.jeevesServer)
    throw new GenerateError(
      'MISSING_PACKAGE_FILE',
      "The plugin package's package.json has no jeevesServer range.",
    );
  return pkg.jeevesServer;
};

/**
 * Versions, zips and checks one plugin's tree.
 *
 * @param name - The plugin's name.
 * @param packageVersion - The package's version.
 * @param tree - Its files, without the manifest.
 * @param manifest - Its manifest for a version, or without one.
 * @returns The plugin.
 */
const build = (
  name: string,
  packageVersion: string,
  tree: FileTree,
  manifest: (version?: string) => Record<string, unknown>,
): GeneratedPlugin => {
  const version = pluginVersion(packageVersion, {
    ...tree,
    [MANIFEST]: jsonFile(manifest()),
  });
  const files = { ...tree, [MANIFEST]: jsonFile(manifest(version)) };
  const zip = zipTree(files);
  checkUploadLimits(name, Object.keys(files).length, zip.length);
  return { name, version, zip, sha256: sha256(zip) };
};

/**
 * Generates both plugins. Same inputs, same bytes.
 *
 * @param inputs - The package's files and version, the host's general
 *   skills, and the instance's config.
 * @returns Both plugins and the instance file.
 * @throws GenerateError when it refuses: no `publicUrl`, a duplicate skill,
 *   a plugin over claude.ai's limits, a missing package file or bad inputs.
 */
export const generate = (inputs: GenerateInputs): GenerateResult => {
  const parsed = parseInputs(inputs);
  const { publicUrl, publicHost } = instanceUrl(parsed.publicUrl);
  const files = parsed.packageFiles;
  const facts: InstanceFacts = {
    plugin: pluginNameFromHost(publicHost),
    publicUrl,
    publicHost,
    brandingName: parsed.brandingName,
    description: parsed.description,
    serverRange: serverRange(files),
    ...(parsed.privacyPolicyUrl === undefined
      ? {}
      : { privacyPolicyUrl: parsed.privacyPolicyUrl }),
  };
  const icon = packageFile(files, `assets/${ICON}`);
  const instance = instanceFile(facts);

  const plugin = build(
    facts.plugin,
    parsed.packageVersion,
    {
      ...subtree(files, 'plugin/instance'),
      [ICON]: icon,
      '.mcp.json': jsonFile(mcpConfig(facts)),
      'hooks/instance.json': jsonFile(instance),
    },
    (version) => instanceManifest(facts, version),
  );
  const skills = build(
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
