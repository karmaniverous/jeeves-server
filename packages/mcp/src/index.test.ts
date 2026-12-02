/**
 * The package's entry point exports the MCP texts and the tool set, and nothing that names a single client.
 */

import { expect, it } from 'vitest';

import * as root from './index.js';
import { SERVER_MCP_GUIDE } from './mcpGuide.js';
import { SERVER_MCP_INSTRUCTIONS } from './mcpInstructions.js';
import { MCP_TOOL_ENTRIES } from './mcpTools.js';

it('exports the guide, the instructions and the tool set', () => {
  expect({ ...root }).toEqual({
    MCP_TOOL_ENTRIES,
    SERVER_MCP_GUIDE,
    SERVER_MCP_INSTRUCTIONS,
  });
});
