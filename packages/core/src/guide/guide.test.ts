/**
 * The jeeves-server rules and skill text in core (next-mcp.md, Instructions and skill; Decision 72): the plugin's skill keeps valid front matter, the MCP guide lists exactly the MCP tool set and shares its paths, access and error sections with the plugin's skill, and the instructions name only real tools and give the upload route as the catalog declares it.
 */

import { validateSkillFrontmatter } from '@karmaniverous/jeeves';
import { toToolName } from '@karmaniverous/jeeves/catalog';
import { describe, expect, it } from 'vitest';

import { SERVER_CATALOG } from '../catalog/serverCatalog.js';
import * as root from '../index.js';
import { MCP_TOOL_ENTRIES, SERVER_MCP_GUIDE } from './mcpGuide.js';
import { SERVER_MCP_INSTRUCTIONS } from './mcpInstructions.js';
import { SERVER_PLUGIN_SKILL } from './pluginSkill.js';
import {
  ACCESS_SECTION,
  ERRORS_SECTION,
  PATHS_SECTION,
} from './skillSections.js';

/** The MCP tool names, from the catalog's tool naming. */
const MCP_TOOL_NAMES = MCP_TOOL_ENTRIES.map((name) =>
  toToolName('server', SERVER_CATALOG.byName(name).name),
);

/** Every `server_*` name a text mentions, once each. */
const toolNamesIn = (text: string): string[] => [
  ...new Set(text.match(/\bserver_[a-z_]+\b/g) ?? []),
];

/** The tool names in the first column of a Markdown table. */
const tableTools = (text: string): string[] =>
  [...text.matchAll(/^\| `(server_[a-z_]+)` \|/gm)].map((m) => m[1]);

describe('the plugin skill', () => {
  it('has name and description front matter', () => {
    expect(validateSkillFrontmatter(SERVER_PLUGIN_SKILL)).toMatchObject({
      name: 'jeeves-server',
    });
  });

  it('carries the shared sections', () => {
    for (const section of [PATHS_SECTION, ACCESS_SECTION, ERRORS_SECTION])
      expect(SERVER_PLUGIN_SKILL).toContain(section);
  });
});

describe('the MCP guide', () => {
  it('is twenty tools, each a catalog entry', () => {
    expect(MCP_TOOL_ENTRIES).toHaveLength(20);
    expect(new Set(MCP_TOOL_NAMES).size).toBe(20);
  });

  it('lists exactly the MCP tools in its tool table, in order', () => {
    expect(tableTools(SERVER_MCP_GUIDE)).toEqual(MCP_TOOL_NAMES);
  });

  it('names no tool an MCP client lacks', () => {
    expect(
      toolNamesIn(SERVER_MCP_GUIDE).filter((t) => !MCP_TOOL_NAMES.includes(t)),
    ).toEqual([]);
  });

  it('carries the shared sections, not the plugin-only ones', () => {
    for (const section of [PATHS_SECTION, ACCESS_SECTION, ERRORS_SECTION])
      expect(SERVER_MCP_GUIDE).toContain(section);
    expect(SERVER_MCP_GUIDE).not.toContain('## Event gateway');
    expect(SERVER_MCP_GUIDE).not.toContain('## Setup');
  });
});

describe('the MCP instructions', () => {
  it('name only MCP tools, server_guide first among them', () => {
    const named = toolNamesIn(SERVER_MCP_INSTRUCTIONS);
    expect(named.filter((t) => !MCP_TOOL_NAMES.includes(t))).toEqual([]);
    expect(named[0]).toBe('server_guide');
  });

  it('give each rule of next-mcp.md', () => {
    for (const rule of [
      'server_search',
      'server_download_link',
      'server_file_image',
      'userConfirmed: true',
      'curl -T',
    ])
      expect(SERVER_MCP_INSTRUCTIONS).toContain(rule);
  });

  it('and the guide say to write with the hash read, and re-read on 409 (Decision 78)', () => {
    for (const text of [SERVER_MCP_INSTRUCTIONS, SERVER_MCP_GUIDE]) {
      expect(text).toContain('expectedSha256');
      expect(text).toMatch(/409[^.]*read it again/);
    }
  });

  it('give the upload route as the catalog declares it', () => {
    const upload = SERVER_CATALOG.byName('fileUpload');
    const prefix = upload.path.replace('*', '');
    expect(`${upload.method} ${prefix}`).toBe('PUT /api/upload/');
    expect(SERVER_MCP_INSTRUCTIONS).toContain(`<server>${prefix}<browse path>`);
    expect(SERVER_MCP_GUIDE).toContain(`<server>${prefix}<browse path>`);
  });
});

it('exports the texts from the main entry', () => {
  expect(root.SERVER_MCP_GUIDE).toBe(SERVER_MCP_GUIDE);
  expect(root.SERVER_MCP_INSTRUCTIONS).toBe(SERVER_MCP_INSTRUCTIONS);
  expect(root.SERVER_PLUGIN_SKILL).toBe(SERVER_PLUGIN_SKILL);
  expect(root.MCP_TOOL_ENTRIES).toBe(MCP_TOOL_ENTRIES);
});
