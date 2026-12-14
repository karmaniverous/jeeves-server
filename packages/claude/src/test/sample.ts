/**
 * Test inputs for `generate()`: this package's real files and a small general-skills tree, read once. Test support only.
 *
 * @packageDocumentation
 */

import { readPackageFiles } from '../files.js';
import type { GenerateInputs } from '../generate/inputs.js';
import { type FileTree, utf8 } from '../generate/tree.js';

/** A general skills tree: one skill at the top, one a grouping folder down. */
export const generalSkills: FileTree = {
  'jeeves-coding/SKILL.md': utf8('---\nname: jeeves-coding\n---\nCode.\n'),
  'jeeves-coding/references/deps.md': utf8('Dependencies.\n'),
  'engineering/jeeves-specs/SKILL.md': utf8('---\nname: jeeves-specs\n---\n'),
  'README.md': utf8('Not a skill.\n'),
};

/** This package's files. */
export const packageFiles = await readPackageFiles();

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
