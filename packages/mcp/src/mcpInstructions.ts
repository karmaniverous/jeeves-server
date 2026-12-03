/**
 * The jeeves-server rules for MCP clients as a content recipe: the server `instructions` an MCP client is given on connecting (next-mcp.md, Instructions and skill), always in its context, from `content/instructions.md`. Short; the detail is in the guide (`server_guide`). Pure description, no I/O.
 *
 * @packageDocumentation
 */

import type { ContentRecipe } from '@karmaniverous/jeeves/content';

import instructions from '../content/instructions.md';

/** The server `instructions` for MCP clients. */
export const SERVER_RULES: ContentRecipe = [instructions];
