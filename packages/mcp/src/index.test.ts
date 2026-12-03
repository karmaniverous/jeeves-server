/**
 * The package's entry point exports the MCP content recipes and the tool set, and nothing that names a single client.
 */

import { expect, it } from 'vitest';

import * as root from './index.js';
import { SERVER_GUIDE } from './mcpGuide.js';
import { SERVER_RULES } from './mcpInstructions.js';
import { MCP_TOOL_ENTRIES } from './mcpTools.js';

it('exports the guide and instruction recipes and the tool set', () => {
  expect({ ...root }).toEqual({
    MCP_TOOL_ENTRIES,
    SERVER_GUIDE,
    SERVER_RULES,
  });
});
