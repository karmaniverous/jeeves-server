/**
 * What jeeves-server's MCP endpoint gives MCP clients: the catalog entries it offers as tools (`MCP_TOOL_ENTRIES`), its tool settings (`mcpToolSettings`), and two content recipes, the server `instructions` (`SERVER_RULES`) and the guide (`SERVER_GUIDE`: the `guide` entry and the `server_guide` tool; the skill resource once the endpoint serves one). Browser-safe descriptions, evaluated with `composeContent`: the service evaluates the guide at runtime, a client plugin at build.
 *
 * @packageDocumentation
 */

export { SERVER_GUIDE } from './mcpGuide.js';
export { SERVER_RULES } from './mcpInstructions.js';
export { MCP_TOOL_ENTRIES } from './mcpTools.js';
export {
  MCP_BROWSE_LIMIT,
  MCP_FILE_CONTENT_FIXED,
  MCP_PATH_PARAMETER,
  type McpToolEntry,
  type McpToolLimits,
  type McpToolSetting,
  mcpToolSettings,
} from './mcpToolSettings.js';
