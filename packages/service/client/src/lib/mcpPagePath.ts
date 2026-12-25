/**
 * The Connect page's route (Decision 35), apart from the page's own modules so the header can link to it without loading them: `/mcp` itself is the MCP endpoint.
 */

/** The Connect page's route, without `/`. */
export const MCP_PAGE_PATH = 'connect';

/** The Connect user guide's route (a document page under the Connect page), without `/`. */
export const MCP_GUIDE_PATH = `${MCP_PAGE_PATH}/guide`;
