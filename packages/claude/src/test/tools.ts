/**
 * A stand-in for an installed `@karmaniverous/jeeves-tools` (which is private): a package that installs with no dependency and answers `--version`, with two operator skills. Test support only.
 *
 * @packageDocumentation
 */

import { type FileTree, utf8 } from '../generate/tree.js';

/** The stand-in's version. */
export const TOOLS_VERSION = '0.13.0';

/** The stand-in's `package.json`. */
export const toolsManifestFile = {
  name: '@karmaniverous/jeeves-tools',
  version: TOOLS_VERSION,
  license: 'UNLICENSED',
  type: 'module',
  bin: { 'jeeves-tools': 'dist/cli/jeeves-tools/index.js' },
  policyVersion: 1,
};

/**
 * A skill's file.
 *
 * @param name - The skill's name.
 * @returns Its `SKILL.md`.
 */
const skill = (name: string): Uint8Array =>
  utf8(
    `---\nname: ${name}\ndescription: A stand-in for the ${name} operator skill, for tests.\n---\n\nUse jeeves-tools.\n`,
  );

/** The stand-in's files. */
export const toolsFiles: FileTree = {
  'package.json': utf8(JSON.stringify(toolsManifestFile)),
  'README.md': utf8('# jeeves-tools\n'),
  'dist/cli/jeeves-tools/index.js': utf8(
    `#!/usr/bin/env node\nconsole.log('${TOOLS_VERSION}');\n`,
  ),
  'dist/skills/jeeves-admin/SKILL.md': skill('jeeves-admin'),
  'dist/skills/jeeves-admin/hand-upgrade.md': utf8('Upgrade by hand.\n'),
  'dist/skills/jeeves-instance-destroy/SKILL.md': skill(
    'jeeves-instance-destroy',
  ),
};
