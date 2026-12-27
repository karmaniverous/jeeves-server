/**
 * What one plugin build is made from (spec 3.20 Design 5, Decision 184): the files read at start (the plugin package's and the host's general skills), and the config facts (`publicUrl`, `branding.name`, the description or its generic line, `privacyPolicyUrl`), with the digest of all of them that keys the build cache. Pure.
 *
 * @packageDocumentation
 */

import { createHash } from 'node:crypto';

import type {
  GenerateInputs,
  ServerFeatures,
} from '@karmaniverous/jeeves-server-claude';

import type { RuntimeConfig } from '../../config/types.js';
import {
  brandingName,
  instanceLabel,
  type McpInstance,
} from '../mcpInstance.js';

/** A file tree: bytes by path. */
export type FileTree = Record<string, Uint8Array>;

/** What this server can do, for the plugin's hooks (server spec 3.23, Design 16). */
export const SERVER_FEATURES: ServerFeatures = { sharing: true };

/** The inputs read once at start. */
export interface StartInputs {
  /** The plugin package's version. */
  packageVersion: string;
  /** Its files (`readPackageFiles`). */
  packageFiles: FileTree;
  /** The host's `skills/general/`. */
  generalSkills: FileTree;
  /** A digest of the three, computed once. */
  digest: string;
}

/** The config facts a build uses. */
export interface ConfigFacts {
  publicUrl?: string;
  brandingName: string;
  description: string;
  privacyPolicyUrl?: string;
}

/**
 * The generic description (Decision 184): the instance by name and host,
 * and what to do with it; no facets are read.
 *
 * @param config - The config (`branding.name`, `publicUrl`).
 * @returns The line.
 */
export const genericDescription = (config: McpInstance): string =>
  `${instanceLabel(config)}: the organisation's shared context. Search it before deciding; server_search_facets shows what it holds.`;

/**
 * The config facts of a build.
 *
 * @param config - The running config.
 * @returns The facts.
 */
export function configFacts(config: RuntimeConfig): ConfigFacts {
  return {
    ...(config.publicUrl ? { publicUrl: config.publicUrl } : {}),
    brandingName: brandingName(config),
    description: config.claude?.description ?? genericDescription(config),
    ...(config.claude?.privacyPolicyUrl
      ? { privacyPolicyUrl: config.claude.privacyPolicyUrl }
      : {}),
  };
}

/**
 * Feed a file tree to a hash, in path order.
 *
 * @param hash - The hash.
 * @param label - The tree's name.
 * @param tree - The files.
 */
function hashTree(
  hash: ReturnType<typeof createHash>,
  label: string,
  tree: FileTree,
): void {
  for (const name of Object.keys(tree).sort()) {
    const file = createHash('sha256').update(tree[name]).digest('hex');
    hash.update(`${label}\0${name}\0${file}\n`);
  }
}

/**
 * The digest of some file trees.
 *
 * @param trees - The trees, by a name for each.
 * @returns Hex SHA-256.
 */
export function treesDigest(trees: Record<string, FileTree>): string {
  const hash = createHash('sha256');
  for (const [label, tree] of Object.entries(trees))
    hashTree(hash, label, tree);
  return hash.digest('hex');
}

/**
 * The digest of the inputs read at start.
 *
 * @param inputs - The package version and both trees.
 * @returns Hex SHA-256.
 */
export function startDigest(inputs: Omit<StartInputs, 'digest'>): string {
  const hash = createHash('sha256').update(`v\0${inputs.packageVersion}\n`);
  hashTree(hash, 'package', inputs.packageFiles);
  hashTree(hash, 'general', inputs.generalSkills);
  return hash.digest('hex');
}

/**
 * The digest of a build's inputs, this server's features among them: what
 * keys the cache.
 *
 * @param start - The inputs read at start.
 * @param facts - The config facts.
 * @param features - What this server can do.
 * @returns Hex SHA-256.
 */
export function buildDigest(
  start: StartInputs,
  facts: ConfigFacts,
  features = SERVER_FEATURES,
): string {
  return createHash('sha256')
    .update(start.digest)
    .update(JSON.stringify([facts, features]))
    .digest('hex');
}

/**
 * `generate()`'s inputs.
 *
 * @param start - The inputs read at start.
 * @param facts - The config facts.
 * @returns The inputs.
 */
export function generateInputs(
  start: StartInputs,
  facts: ConfigFacts,
): GenerateInputs {
  return {
    packageVersion: start.packageVersion,
    packageFiles: start.packageFiles,
    generalSkills: start.generalSkills,
    ...facts,
  };
}
