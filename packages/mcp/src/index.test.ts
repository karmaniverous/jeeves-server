/**
 * The package's entry point exports the MCP content recipes, the tool set and its settings, and nothing that names a single client.
 */

import { expect, it } from 'vitest';

import * as root from './index.js';
import { MCP_SKILL, SERVER_GUIDE } from './mcpGuide.js';
import { SERVER_RULES } from './mcpInstructions.js';
import { MCP_TOOL_ENTRIES, MCP_TOOL_PREFIX } from './mcpTools.js';
import * as settings from './mcpToolSettings.js';

it('exports the guide and instruction recipes, the tool set and its settings', () => {
  expect({ ...root }).toEqual({
    ...settings,
    MCP_SKILL,
    MCP_TOOL_ENTRIES,
    MCP_TOOL_PREFIX,
    SERVER_GUIDE,
    SERVER_RULES,
  });
});
