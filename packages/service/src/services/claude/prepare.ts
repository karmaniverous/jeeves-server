/**
 * Reads what generation needs once at start (spec 3.20 Design 5, Decision 176): the plugin package (`pluginPackage.ts`), its files, and the host's general skills (`generalSkills.ts`). An update to either takes a restart. Reads the file system and imports the package.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { packageDirectorySync } from 'package-directory';

import type { RuntimeConfig } from '../../config/types.js';
import { errorText } from '../../util/errorText.js';
import { packageVersion } from '../../util/packageVersion.js';
import { startDigest, type StartInputs } from './buildInputs.js';
import { findGeneralSkills } from './generalSkills.js';
import {
  loadPlugin,
  PLUGIN_PACKAGE,
  type PluginModule,
  type PluginRefusal,
} from './pluginPackage.js';

/** What start found. */
export type Prepared =
  /** No plugin is served: the package is missing or out of range. */
  | { refusal: PluginRefusal }
  /** The package is usable, but its inputs couldn't be read. */
  | { module: PluginModule; error: string }
  /** Ready to generate; `workspace` when the ranges went unchecked. */
  | { module: PluginModule; start: StartInputs; workspace: boolean };

/**
 * This service's package root.
 *
 * @returns The folder holding its `package.json`.
 */
export const serviceRoot = (): string => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return packageDirectorySync({ cwd: here }) ?? here;
};

/**
 * The service's own peer range on the plugin package.
 *
 * @param root - The service's package root.
 * @returns The range in its `package.json`.
 */
export function peerRangeOf(root: string): string {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(root, 'package.json'), 'utf8'),
  ) as { peerDependencies?: Record<string, string> };
  return pkg.peerDependencies?.[PLUGIN_PACKAGE] ?? '';
}

/**
 * Loads the package and reads both inputs.
 *
 * @param config - The config at start (`claude.pluginDir`, `claude.jeevesDir`).
 * @param root - The service's package root.
 * @returns What start found.
 */
export async function prepare(
  config: RuntimeConfig,
  root: string = serviceRoot(),
): Promise<Prepared> {
  const load = await loadPlugin({
    ...(config.claude?.pluginDir ? { pluginDir: config.claude.pluginDir } : {}),
    peerRange: peerRangeOf(root),
    serviceVersion: packageVersion,
    // A checkout's own packages/claude, beside packages/service.
    workspaceDir: path.join(root, '..', 'claude'),
  });
  if (!load.ok) return { refusal: load.refusal };
  const { module, version } = load.plugin;
  try {
    const general = await findGeneralSkills({
      ...(config.claude?.jeevesDir
        ? { jeevesDir: config.claude.jeevesDir }
        : {}),
      serviceRoot: root,
    });
    const inputs = {
      packageVersion: version,
      packageFiles: await module.readPackageFiles(load.plugin.root),
      generalSkills: await module.readTree(general),
    };
    return {
      module,
      start: { ...inputs, digest: startDigest(inputs) },
      workspace: load.plugin.workspace,
    };
  } catch (error) {
    return {
      module,
      error: errorText(error),
    };
  }
}
