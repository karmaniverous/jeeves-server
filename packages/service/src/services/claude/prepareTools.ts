/**
 * Finds and reads the host's `@karmaniverous/jeeves-tools` once at start (spec 3.22 Design 2): in `claude.toolsDir`, or beside the service, and nowhere else, so that a copy an operator installed for their own use is never offered. Checks that the installed plugin package can build `jeeves-admin`. An update to either takes a restart. Reads the file system.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import type { RuntimeConfig } from '../../config/types.js';
import { errorText } from '../../util/errorText.js';
import { type FileTree, treesDigest } from './buildInputs.js';
import { type AdminModule, PLUGIN_PACKAGE } from './pluginPackage.js';
import { type Prepared, serviceRoot } from './prepare.js';

/** What start found of jeeves-tools. */
export type PreparedTools =
  /** Nothing to offer, and nothing wrong: it isn't installed. */
  | { absent: true }
  /** It is installed, but can't be offered. */
  | { problem: { code: string; message: string } }
  /** Ready to build. */
  | {
      module: AdminModule;
      /** The plugin package's files. */
      packageFiles: FileTree;
      /** jeeves-tools' own files. */
      toolsFiles: FileTree;
      /** Where jeeves-tools is, for messages. */
      root: string;
      /** A digest of both trees. */
      digest: string;
    };

/**
 * Where jeeves-tools is, if it is installed: `claude.toolsDir` whatever it
 * holds, since the operator named it, else the folder beside the service.
 *
 * @param config - The config at start.
 * @param root - The service's package root.
 * @returns The package's root folder, or undefined.
 */
function toolsRoot(config: RuntimeConfig, root: string): string | undefined {
  if (config.claude?.toolsDir) return config.claude.toolsDir;
  // <root>/@karmaniverous/jeeves-server: the scope's parent is <root>.
  const beside = path.join(
    path.dirname(path.dirname(root)),
    '@karmaniverous',
    'jeeves-tools',
  );
  return fs.existsSync(beside) ? beside : undefined;
}

/**
 * Reads what building `jeeves-admin` needs.
 *
 * @param config - The config at start (`claude.toolsDir`).
 * @param prepared - What start prepared for the instance's own plugins:
 *   without it nothing is offered, and its own error says why.
 * @param root - The service's package root.
 * @returns What start found; never throws.
 */
export async function prepareTools(
  config: RuntimeConfig,
  prepared: Prepared,
  root: string = serviceRoot(),
): Promise<PreparedTools> {
  const dir = toolsRoot(config, root);
  if (dir === undefined || !('start' in prepared)) return { absent: true };
  const { generateAdmin, readToolsFiles } = prepared.module;
  if (!generateAdmin || !readToolsFiles)
    return {
      problem: {
        code: 'PACKAGE_TOO_OLD',
        message: `${PLUGIN_PACKAGE} ${prepared.start.packageVersion} can't build jeeves-admin: install 0.5.0 or later and restart the service.`,
      },
    };
  try {
    const { packageFiles } = prepared.start;
    const toolsFiles = await readToolsFiles(dir);
    return {
      module: { generateAdmin, readToolsFiles },
      packageFiles,
      toolsFiles,
      root: dir,
      digest: treesDigest({ package: packageFiles, tools: toolsFiles }),
    };
  } catch (error) {
    return {
      problem: {
        code: 'NO_INPUTS',
        message: `jeeves-tools could not be read from ${dir}: ${errorText(error)}`,
      },
    };
  }
}
