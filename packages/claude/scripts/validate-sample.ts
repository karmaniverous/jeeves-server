/**
 * Generates a sample of each plugin from this package, the installed `@karmaniverous/jeeves` general skills (plus one skill a grouping folder down) and a stand-in for jeeves-tools, unzips each into a temporary folder and runs `claude plugin validate --strict` on it, with `--profile directory` for the two that a marketplace lists. Exits non-zero when any fails. Writes only under the OS temp folder.
 *
 * @packageDocumentation
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { unzipSync } from 'fflate';

import {
  generate,
  generateAdmin,
  readPackageFiles,
  readTree,
} from '../src/index.js';
import { toolsFiles } from '../src/test/tools.js';

const require = createRequire(import.meta.url);
const jeevesRoot = dirname(
  require.resolve('@karmaniverous/jeeves/package.json'),
);

const packageFiles = await readPackageFiles();
const result = generate({
  packageVersion: '0.0.0',
  packageFiles,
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
// jeeves-tools is private, so a stand-in takes its place.
const admin = generateAdmin({
  packageFiles,
  toolsFiles,
  publicUrl: 'https://jeeves.example.com',
  brandingName: 'Jeeves',
});

const root = mkdtempSync(join(tmpdir(), 'jeeves-claude-sample-'));
try {
  for (const plugin of [result.plugin, result.skills, admin.plugin]) {
    const dir = join(root, plugin.name);
    for (const [path, bytes] of Object.entries(unzipSync(plugin.zip))) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), bytes);
    }
    console.log(`${plugin.name} ${plugin.version}`);
    // The directory's rules ask for a marketplace install line in the README,
    // which jeeves-admin can't have: no marketplace lists it.
    const profile = plugin === admin.plugin ? [] : ['--profile', 'directory'];
    execFileSync(
      'claude',
      ['plugin', 'validate', '--strict', ...profile, dir],
      { stdio: 'inherit' },
    );
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
