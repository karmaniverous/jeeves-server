/**
 * The jeeves-server rules for MCP clients: the server `instructions` an MCP client is given on connecting (next-mcp.md, Instructions and skill), always in its context, from `content/instructions.md`. Short; the detail is in the guide (`server_guide`). Pure; the file is inlined at build time.
 *
 * @packageDocumentation
 */

import instructions from '../content/instructions.md';

/** The server `instructions` for MCP clients. */
export const SERVER_MCP_INSTRUCTIONS: string = instructions;
