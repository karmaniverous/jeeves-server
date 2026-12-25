/**
 * A stand-in for an installed `@karmaniverous/jeeves-tools` (which is private), written to disk: a package of a given version with one operator skill. And the `jeeves-admin` service over one, with the real plugin package. Test support only.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import * as claudePackage from '@karmaniverous/jeeves-server-claude';

import type { RuntimeConfig } from '../config/types.js';
import { startAdminPlugin } from '../services/claude/adminPlugin.js';
import { startDigest } from '../services/claude/buildInputs.js';
import type { Prepared } from '../services/claude/prepare.js';
import { prepareTools } from '../services/claude/prepareTools.js';

/** The stand-in's version unless a test gives another. */
export const TOOLS_VERSION = '0.13.0';

/**
 * Writes the stand-in, replacing one already there.
 *
 * @param dir - The package's root folder.
 * @param version - Its version.
 * @returns The folder.
 */
export function writeToolsPackage(dir: string, version = TOOLS_VERSION) {
  const files = {
    'package.json': JSON.stringify({
      name: '@karmaniverous/jeeves-tools',
      version,
      type: 'module',
      bin: { 'jeeves-tools': 'dist/cli/jeeves-tools/index.js' },
      policyVersion: 1,
    }),
    'README.md': '# jeeves-tools\n',
    'dist/cli/jeeves-tools/index.js': `#!/usr/bin/env node\nconsole.log('${version}');\n`,
    'dist/skills/jeeves-admin/SKILL.md':
      '---\nname: jeeves-admin\ndescription: A stand-in operator skill, for tests.\n---\n\nUse jeeves-tools.\n',
  };
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [rel, text] of Object.entries(files)) {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  return dir;
}

/** What start prepares with the real plugin package and no general skills. */
export async function preparedPackage(): Promise<
  Extract<Prepared, { start: unknown }>
> {
  const inputs = {
    packageVersion: '0.5.0',
    packageFiles: await claudePackage.readPackageFiles(),
    generalSkills: {},
  };
  return {
    module: claudePackage,
    start: { ...inputs, digest: startDigest(inputs) },
    workspace: false,
  };
}

/**
 * Starts the `jeeves-admin` service over an installed stand-in.
 *
 * @param config - The config, its cache folder's place included.
 * @param toolsDir - The stand-in's folder (it may not exist).
 * @param now - The clock.
 * @returns The service.
 */
export const startToolsOffer = async (
  config: RuntimeConfig,
  toolsDir: string,
  now?: () => number,
) => {
  const withDir = { ...config, claude: { ...config.claude, toolsDir } };
  return startAdminPlugin({
    config: withDir,
    prepared: await prepareTools(withDir, await preparedPackage()),
    logger: { info: () => undefined, warn: () => undefined },
    ...(now ? { now } : {}),
  });
};
