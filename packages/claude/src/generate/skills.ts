/**
 * `jeeves-skills`' `skills/` folder: this package's skills and every skill folder of the host's `skills/general/`, a skill one grouping folder down written in at `skills/<skill>/` (Claude plugin spec Decisions 60, 62, 64). Pure.
 *
 * @packageDocumentation
 */

import { GenerateError } from './errors.js';
import { type FileTree, prefixed, sortedPaths, subtree } from './tree.js';

const SKILL_FILE = 'SKILL.md';

/** A skill folder found in a tree. */
interface SkillFolder {
  /** The skill's name: its folder's name. */
  name: string;
  /** Where it was found, for messages. */
  from: string;
  /** Its files, by path inside the folder. */
  files: FileTree;
}

/**
 * The skill folders of a tree: each folder holding a `SKILL.md`, at the top
 * or, when `grouped`, one folder down inside a folder that is no skill. A file
 * in no skill folder is left out.
 *
 * @param tree - The files, by path inside the skills folder.
 * @param origin - Where the tree comes from, for messages.
 * @param grouped - Whether a skill may sit one grouping folder down.
 * @returns The skill folders, in path order.
 */
const skillFolders = (
  tree: FileTree,
  origin: string,
  grouped: boolean,
): SkillFolder[] => {
  const top = new Set<string>();
  const nested: string[] = [];
  for (const path of sortedPaths(tree)) {
    const parts = path.split('/');
    const folder = parts.slice(0, -1).join('/');
    if (parts.at(-1) !== SKILL_FILE) continue;
    if (parts.length === 2) top.add(folder);
    else if (grouped && parts.length === 3) nested.push(folder);
  }
  const folders = [
    ...top,
    ...nested.filter((folder) => !top.has(folder.split('/', 1).join())),
  ];
  return folders.map((folder) => ({
    name: folder.slice(folder.lastIndexOf('/') + 1),
    from: `${origin}/${folder}`,
    files: subtree(tree, folder),
  }));
};

/**
 * `jeeves-skills`' skills, by path inside the plugin (`skills/<name>/…`).
 *
 * @param ownSkills - This package's `skills/`, by path inside it.
 * @param generalSkills - The host's `skills/general/`, by path inside it.
 * @returns The files of every skill.
 * @throws GenerateError (`DUPLICATE_SKILL`) when two skills share a name.
 */
export const collectSkills = (
  ownSkills: FileTree,
  generalSkills: FileTree,
): FileTree => {
  const skills = [
    ...skillFolders(ownSkills, 'skills', false),
    ...skillFolders(generalSkills, 'skills/general', true),
  ];
  const seen = new Map<string, string>();
  for (const skill of skills) {
    const first = seen.get(skill.name);
    if (first !== undefined)
      throw new GenerateError(
        'DUPLICATE_SKILL',
        `Two skills are named ${skill.name}: ${first} and ${skill.from}.`,
      );
    seen.set(skill.name, skill.from);
  }
  return Object.assign(
    {},
    ...skills.map((skill) => prefixed(skill.files, `skills/${skill.name}`)),
  ) as FileTree;
};
