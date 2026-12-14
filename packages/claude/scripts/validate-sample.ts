/**
 * Generates a sample of both plugins from this package and the installed `@karmaniverous/jeeves` general skills (plus one skill a grouping folder down), unzips each into a temporary folder and runs `claude plugin validate --strict --profile directory` on it. Exits non-zero when either fails. Writes only under the OS temp folder.
 *
 * @packageDocumentation
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { unzipSync } from 'fflate';

import { generate, readPackageFiles, readTree } from '../src/index.js';

const require = createRequire(import.meta.url);
const jeevesRoot = dirname(
  require.resolve('@karmaniverous/jeeves/package.json'),
);

const result = generate({
  packageVersion: '0.0.0',
  packageFiles: await readPackageFiles(),
  generalSkills: {
    ...(await readTree(join(jeevesRoot, 'skills', 'general'))),
    // One skill a grouping folder down, so validation sees one written in.
    'group/jeeves-sample/SKILL.md': new TextEncoder().encode(
      '---\nname: jeeves-sample\ndescription: A sample skill one grouping folder down, written in at skills/jeeves-sample/.\n---\n\nA sample.\n',
    ),
  },
  publicUrl: 'https://jeeves.example.com',
  brandingName: 'Jeeves',
  description:
    "Jeeves (jeeves.example.com): the organisation's shared context. Search it before deciding; server_search_facets shows what it holds.",
  privacyPolicyUrl: 'https://jeeves.example.com/privacy',
});

const root = mkdtempSync(join(tmpdir(), 'jeeves-claude-sample-'));
try {
  for (const plugin of [result.plugin, result.skills]) {
    const dir = join(root, plugin.name);
    for (const [path, bytes] of Object.entries(unzipSync(plugin.zip))) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), bytes);
    }
    console.log(`${plugin.name} ${plugin.version}`);
    execFileSync(
      'claude',
      ['plugin', 'validate', '--strict', '--profile', 'directory', dir],
      { stdio: 'inherit' },
    );
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
