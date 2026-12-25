/**
 * What `generate()` and `generateAdmin()` share: taking a file and a supported range from this package's files, and turning a plugin's tree into its versioned zip. Pure, apart from hashing.
 *
 * @packageDocumentation
 */

import {
  checkUploadLimits,
  pluginVersion,
  sha256,
  zipTree,
} from './archive.js';
import { GenerateError } from './errors.js';
import { type FileTree, jsonFile, text } from './tree.js';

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

const MANIFEST = '.claude-plugin/plugin.json';

/**
 * A file the package must carry.
 *
 * @param files - The package's files.
 * @param path - The file's path in the package.
 * @returns Its bytes.
 * @throws GenerateError (`MISSING_PACKAGE_FILE`).
 */
export const packageFile = (files: FileTree, path: string): Uint8Array => {
  if (!Object.hasOwn(files, path))
    throw new GenerateError(
      'MISSING_PACKAGE_FILE',
      `The plugin package has no ${path}.`,
    );
  return files[path];
};

/**
 * A version range this package's `package.json` declares: `jeevesServer`
 * (the servers it supports) or `jeevesTools` (the jeeves-tools it does).
 *
 * @param files - The package's files.
 * @param field - The field.
 * @returns The range.
 * @throws GenerateError (`MISSING_PACKAGE_FILE`) without one.
 */
export const supportedRange = (
  files: FileTree,
  field: 'jeevesServer' | 'jeevesTools',
): string => {
  const pkg = JSON.parse(text(packageFile(files, 'package.json'))) as Record<
    string,
    unknown
  >;
  const range = pkg[field];
  if (typeof range !== 'string' || !range)
    throw new GenerateError(
      'MISSING_PACKAGE_FILE',
      `The plugin package's package.json has no ${field} range.`,
    );
  return range;
};

/**
 * Versions, zips and checks one plugin's tree.
 *
 * @param name - The plugin's name.
 * @param baseVersion - The version its content's hash is added to.
 * @param tree - Its files, without the manifest.
 * @param manifest - Its manifest for a version, or without one.
 * @returns The plugin.
 */
export const buildPlugin = (
  name: string,
  baseVersion: string,
  tree: FileTree,
  manifest: (version?: string) => Record<string, unknown>,
): GeneratedPlugin => {
  const version = pluginVersion(baseVersion, {
    ...tree,
    [MANIFEST]: jsonFile(manifest()),
  });
  const files = { ...tree, [MANIFEST]: jsonFile(manifest(version)) };
  const zip = zipTree(files);
  checkUploadLimits(name, Object.keys(files).length, zip.length);
  return { name, version, zip, sha256: sha256(zip) };
};
