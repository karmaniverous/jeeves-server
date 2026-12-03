/**
 * What jeeves-server's MCP endpoint gives MCP clients: the catalog entries it offers as tools (`MCP_TOOL_ENTRIES`), and two content recipes, the server `instructions` (`SERVER_RULES`) and the guide (`SERVER_GUIDE`: the `guide` entry, the `server_guide` tool and the skill). Browser-safe descriptions: the service evaluates the recipes at runtime, a client plugin at build (`composeContent`).
 *
 * @packageDocumentation
 */

export { SERVER_GUIDE } from './mcpGuide.js';
export { SERVER_RULES } from './mcpInstructions.js';
export { MCP_TOOL_ENTRIES } from './mcpTools.js';
