/**
 * What `generateAdmin()` takes from the installed `@karmaniverous/jeeves-tools`: its version and `policyVersion`, checked against the range this package supports, and its operator skills. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { parseJson } from '../hooks/json.js';
import { inRange } from '../hooks/semverRange.js';
import { GenerateError } from './errors.js';
import { type FileTree, subtree, text } from './tree.js';

/** The package `jeeves-admin` carries. */
export const TOOLS_PACKAGE = '@karmaniverous/jeeves-tools';

/** Where jeeves-tools keeps its operator skills. */
const SKILLS = 'dist/skills';

/** The parts of jeeves-tools' `package.json` read here. */
const toolsManifestSchema = z.looseObject({
  name: z.literal(TOOLS_PACKAGE),
  version: z.string(),
  /** From 0.13.0: the version of its operator policies. */
  policyVersion: z.int().nonnegative().optional(),
});

/** jeeves-tools, as its `package.json` describes it. */
export type ToolsManifest = Pick<
  z.infer<typeof toolsManifestSchema>,
  'version' | 'policyVersion'
>;

/**
 * jeeves-tools' version and `policyVersion`.
 *
 * @param files - Its files.
 * @param range - The versions this package supports (`jeevesTools`).
 * @returns Both, `policyVersion` left out when its `package.json` has none.
 * @throws GenerateError `INVALID_TOOLS` when the files aren't jeeves-tools',
 *   `TOOLS_OUT_OF_RANGE` when its version is outside the range.
 */
export const toolsManifest = (
  files: FileTree,
  range: string,
): ToolsManifest => {
  const manifest = Object.hasOwn(files, 'package.json')
    ? parseJson(text(files['package.json']))
    : undefined;
  const parsed = toolsManifestSchema.safeParse(manifest);
  if (!parsed.success)
    throw new GenerateError(
      'INVALID_TOOLS',
      `The folder doesn't hold ${TOOLS_PACKAGE}, or its package.json can't be read: ${z.prettifyError(parsed.error)}`,
    );
  const { version, policyVersion } = parsed.data;
  const supported = inRange(version, range);
  if (supported === null)
    throw new GenerateError(
      'INVALID_TOOLS',
      `${TOOLS_PACKAGE}'s version (${version}) isn't a version, or the plugin package's jeevesTools range (${range}) can't be read.`,
    );
  if (!supported)
    throw new GenerateError(
      'TOOLS_OUT_OF_RANGE',
      `${TOOLS_PACKAGE} ${version} is outside the range the plugin package supports (${range}): install a version in it.`,
    );
  return { version, ...(policyVersion === undefined ? {} : { policyVersion }) };
};

/**
 * jeeves-tools' operator skills: every folder of its `dist/skills`,
 * unchanged. A file beside the folders is no skill and is left out.
 *
 * @param files - Its files.
 * @returns The skills' files, by path inside `dist/skills`.
 * @throws GenerateError (`INVALID_TOOLS`) without a skill.
 */
export const toolsSkills = (files: FileTree): FileTree => {
  const skills = Object.fromEntries(
    Object.entries(subtree(files, SKILLS)).filter(([path]) =>
      path.includes('/'),
    ),
  );
  if (!Object.keys(skills).some((path) => /^[^/]+\/SKILL\.md$/.test(path)))
    throw new GenerateError(
      'INVALID_TOOLS',
      `${TOOLS_PACKAGE} has no skills in ${SKILLS}: install a built package.`,
    );
  return skills;
};
