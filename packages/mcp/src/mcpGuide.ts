/**
 * The jeeves-server guide for MCP clients (Decision 72): the text of the `guide` entry, the `server_guide` tool and the MCP skill resource, stitched from the Markdown files in `content/guide/` in reading order. Pure; the files are inlined at build time.
 *
 * @packageDocumentation
 */

import access from '../content/guide/access.md';
import errors from '../content/guide/errors.md';
import intro from '../content/guide/intro.md';
import pathsAndLinks from '../content/guide/paths-and-links.md';
import tools from '../content/guide/tools.md';
import workingWithFiles from '../content/guide/working-with-files.md';

/** The guide's sections, in reading order. */
export const MCP_GUIDE_SECTIONS = {
  intro,
  tools,
  workingWithFiles,
  pathsAndLinks,
  access,
  errors,
} as const;

/** The jeeves-server guide for MCP clients (Markdown). */
export const SERVER_MCP_GUIDE = Object.values(MCP_GUIDE_SECTIONS).join('\n');
