/**
 * What one plugin build is made from (spec 3.20 Design 5, Decision 184): the files read at start (the plugin package's and the host's general skills), and the config facts (`publicUrl`, `branding.name`, the description or its generic line, `privacyPolicyUrl`), with the digest of all of them that keys the build cache. Pure.
 *
 * @packageDocumentation
 */

import { createHash } from 'node:crypto';

import type { GenerateInputs } from '@karmaniverous/jeeves-server-claude';

import type { RuntimeConfig } from '../../config/types.js';
import { brandingName } from '../mcpInstance.js';

/** A file tree: bytes by path. */
export type FileTree = Record<string, Uint8Array>;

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
 * @param name - `branding.name`.
 * @param publicUrl - `publicUrl`, if set.
 * @returns The line.
 */
export function genericDescription(name: string, publicUrl?: string): string {
  const host = publicUrl ? URL.parse(publicUrl)?.hostname : undefined;
  const instance = host ? `${name} (${host})` : name;
  return `${instance}: the organisation's shared context. Search it before deciding; server_search_facets shows what it holds.`;
}

/**
 * The config facts of a build.
 *
 * @param config - The running config.
 * @returns The facts.
 */
export function configFacts(config: RuntimeConfig): ConfigFacts {
  const name = brandingName(config);
  return {
    ...(config.publicUrl ? { publicUrl: config.publicUrl } : {}),
    brandingName: name,
    description:
      config.claude?.description ?? genericDescription(name, config.publicUrl),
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
 * The digest of a build's inputs: what keys the cache.
 *
 * @param start - The inputs read at start.
 * @param facts - The config facts.
 * @returns Hex SHA-256.
 */
export function buildDigest(start: StartInputs, facts: ConfigFacts): string {
  return createHash('sha256')
    .update(start.digest)
    .update(JSON.stringify(facts))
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
