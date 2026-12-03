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
import tools from '../content/guide/tools.md';
import workingWithFiles from '../content/guide/working-with-files.md';

/** The guide's own sections (bundled), by name. */
export const MCP_GUIDE_SECTIONS = {
  intro,
  tools,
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

/** The jeeves-server guide for MCP clients: the `guide` entry and the `server_guide` tool (the skill resource once the endpoint serves one). */
export const SERVER_GUIDE: ContentRecipe = [
  intro,
  tools,
  workingWithFiles,
  DESTRUCTIVE_CONFIRMATION_PART,
  pathsAndLinks,
  access,
  errors,
];
