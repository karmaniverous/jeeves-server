/**
 * What jeeves-server's MCP endpoint gives MCP clients: the catalog entries it offers as tools (`MCP_TOOL_ENTRIES`), the server `instructions` (`SERVER_MCP_INSTRUCTIONS`) and the guide (`SERVER_MCP_GUIDE`, the `server_guide` tool and the skill). Pure data, browser-safe: imports only `@karmaniverous/jeeves-server-core/catalog` types.
 *
 * @packageDocumentation
 */

export { SERVER_MCP_GUIDE } from './mcpGuide.js';
export { SERVER_MCP_INSTRUCTIONS } from './mcpInstructions.js';
export { MCP_TOOL_ENTRIES } from './mcpTools.js';
