/**
 * Test inputs for `generate()` and `generateAdmin()`: this package's real source files, stand-in hook scripts and a small general-skills tree, read once. Test support only.
 *
 * @packageDocumentation
 */

import { readSourceFiles } from '../files.js';
import type {
  GenerateAdminInputs,
  GenerateInputs,
} from '../generate/inputs.js';
import { type FileTree, utf8 } from '../generate/tree.js';
import { toolsFiles } from './tools.js';

/** A general skills tree: one skill at the top, one a grouping folder down. */
export const generalSkills: FileTree = {
  'jeeves-coding/SKILL.md': utf8('---\nname: jeeves-coding\n---\nCode.\n'),
  'jeeves-coding/references/deps.md': utf8('Dependencies.\n'),
  'engineering/jeeves-specs/SKILL.md': utf8('---\nname: jeeves-specs\n---\n'),
  'README.md': utf8('Not a skill.\n'),
};

/**
 * This package's files, with stand-ins for the built hook scripts, so that
 * tests neither need a build nor change with the bundler's output.
 */
export const packageFiles: FileTree = {
  ...(await readSourceFiles()),
  'plugin/instance/hooks/launch.mjs': utf8('// The launcher.\n'),
  'plugin/jeeves-skills/hooks/launch.mjs': utf8('// The launcher.\n'),
  'plugin/jeeves-admin/hooks/launch.mjs': utf8('// The launcher.\n'),
  'plugin/instance/hooks/jeeves.mjs': utf8('// The hooks.\n'),
  'plugin/instance/hooks/node-check.mjs': utf8('// The Node check.\n'),
  'plugin/jeeves-skills/hooks/review.mjs': utf8('// The PR review hooks.\n'),
  'plugin/jeeves-admin/hooks/admin.mjs': utf8('// The admin hooks.\n'),
};

/** Inputs for one instance. */
export const sampleInputs: GenerateInputs = {
  packageVersion: '0.1.0',
  packageFiles,
  generalSkills,
  publicUrl: 'https://jeeves.johngalt.id',
  brandingName: 'Jeeves',
  description:
    "Jeeves (jeeves.johngalt.id): the organisation's shared context. Search it before deciding; server_search_facets shows what it holds.",
  privacyPolicyUrl: 'https://jeeves.johngalt.id/privacy',
};

/** Inputs for one instance's `jeeves-admin`. */
export const sampleAdminInputs: GenerateAdminInputs = {
  packageFiles,
  toolsFiles,
  publicUrl: 'https://jeeves.johngalt.id',
  brandingName: 'Jeeves',
};
