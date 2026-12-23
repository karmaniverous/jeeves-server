/**
 * The jeeves-server guide for MCP clients (Decision 72) as a content recipe: the guide's own sections from `content/guide/` in reading order, with jeeves' platform part on destructive calls after the file work. Pure description, no I/O; the service evaluates it per call, a client plugin at build.
 *
 * @packageDocumentation
 */

import {
  type ContentRecipe,
  packageSource,
  platformContent,
} from '@karmaniverous/jeeves/content';

import access from '../content/guide/access.md';
import errors from '../content/guide/errors.md';
import intro from '../content/guide/intro.md';
import pathsAndLinks from '../content/guide/paths-and-links.md';
import search from '../content/guide/search.md';
import tools from '../content/guide/tools.md';
import workingWithFiles from '../content/guide/working-with-files.md';

/** The guide's own sections (bundled), by name. */
export const MCP_GUIDE_SECTIONS = {
  intro,
  tools,
  search,
  workingWithFiles,
  pathsAndLinks,
  access,
  errors,
} as const;

/**
 * jeeves' platform part on destructive calls: read from the installed jeeves
 * (a global update reaches the next call at runtime), the text of the jeeves
 * this package depends on when it is missing.
 */
export const DESTRUCTIVE_CONFIRMATION_PART = packageSource(
  '@karmaniverous/jeeves',
  'destructiveConfirmation',
  {
    onMissing: 'fallback',
    fallback: platformContent.destructiveConfirmation,
  },
);

/** The skill resource `/mcp` serves the guide as, and its name. The Claude plugin installs no copy of it: its clients read it from `/mcp`. */
export const MCP_SKILL = {
  /**
   * What a client reads. It ends in `SKILL.md` so clients that know skills
   * recognise it.
   */
  uri: 'skill://jeeves-server/SKILL.md',
  /** What clients list the skill as. */
  name: 'jeeves-server',
} as const;

/** The jeeves-server guide for MCP clients: the `guide` entry, the `server_guide` tool and `/mcp`'s skill resource. */
export const SERVER_GUIDE: ContentRecipe = [
  intro,
  tools,
  search,
  workingWithFiles,
  DESTRUCTIVE_CONFIRMATION_PART,
  pathsAndLinks,
  access,
  errors,
];
