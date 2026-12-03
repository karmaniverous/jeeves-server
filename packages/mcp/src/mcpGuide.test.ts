/**
 * The texts jeeves-server's MCP endpoint gives MCP clients (next-mcp.md, Instructions and skill; Decision 72), evaluated as a client plugin's build would: the guide lists exactly the MCP tool set and names no other tool, its paths, access and errors are written for an MCP key (no admin routes, no plugin key), it carries jeeves' platform part on destructive calls, and the instructions name only real tools and give the upload route as the catalog declares it.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { composeContent } from '@karmaniverous/jeeves';
import { toToolName } from '@karmaniverous/jeeves/catalog';
import {
  type ContentRecipe,
  platformContent,
} from '@karmaniverous/jeeves/content';
import { SERVER_CATALOG } from '@karmaniverous/jeeves-server-core/catalog';
import { describe, expect, it } from 'vitest';

import {
  DESTRUCTIVE_CONFIRMATION_PART,
  MCP_GUIDE_SECTIONS,
  SERVER_GUIDE,
} from './mcpGuide.js';
import { SERVER_RULES } from './mcpInstructions.js';
import { MCP_TOOL_ENTRIES, MCP_TOOL_PREFIX } from './mcpTools.js';

/** A recipe evaluated at build, from this package's own dependencies (a missing part throws). */
const evaluate = (recipe: ContentRecipe) =>
  composeContent(recipe, { context: 'build', from: import.meta.url });

const guideText = await evaluate(SERVER_GUIDE);
const rulesText = await evaluate(SERVER_RULES);

/** The MCP tool names, from the catalog's tool naming. */
const MCP_TOOL_NAMES = MCP_TOOL_ENTRIES.map((name) =>
  toToolName(MCP_TOOL_PREFIX, SERVER_CATALOG.byName(name).name),
);

/** Every `server_*` name a text mentions, once each. */
const toolNamesIn = (text: string): string[] => [
  ...new Set(text.match(/\bserver_[a-z_]+\b/g) ?? []),
];

/** The tool names in the first column of a Markdown table. */
const tableTools = (text: string): string[] =>
  [...text.matchAll(/^\| `(server_[a-z_]+)` \|/gm)].map((m) => m[1]);

describe('the MCP guide', () => {
  it('is twenty tools, each a catalog entry', () => {
    expect(MCP_TOOL_ENTRIES).toHaveLength(20);
    expect(new Set(MCP_TOOL_NAMES).size).toBe(20);
  });

  it('lists exactly the MCP tools in its tool table, in order', () => {
    expect(tableTools(guideText)).toEqual(MCP_TOOL_NAMES);
  });

  it('names no tool an MCP client lacks', () => {
    expect(
      toolNamesIn(guideText).filter((t) => !MCP_TOOL_NAMES.includes(t)),
    ).toEqual([]);
  });

  it('has its own paths, access and errors, with nothing an MCP key cannot use', () => {
    for (const heading of ['## Paths and links', '## Access', '## Errors'])
      expect(guideText).toContain(heading);
    for (const other of [
      '_plugin',
      '/config/apply',
      '/api/runner',
      '## Event gateway',
      '## Setup',
    ])
      expect(guideText).not.toContain(other);
  });
});

describe("the guide's platform part", () => {
  it("is jeeves' destructiveConfirmation, read from the installed jeeves", () => {
    expect(DESTRUCTIVE_CONFIRMATION_PART).toMatchObject({
      package: '@karmaniverous/jeeves',
      ref: 'destructiveConfirmation',
    });
    expect(guideText).toContain(platformContent.destructiveConfirmation.trim());
  });

  it('falls back to the text of the jeeves this package depends on where none is installed', async () => {
    const nowhere = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-guide-'));
    try {
      // At build a missing part without a fallback throws.
      const logged: string[] = [];
      const record = (message: string) => {
        logged.push(message);
      };
      const text = await composeContent(SERVER_GUIDE, {
        context: 'build',
        from: nowhere,
        logger: { info: record, warn: record },
      });
      expect(text).toContain(platformContent.destructiveConfirmation.trim());
      // The fallback was used, not a jeeves found above the temporary folder.
      expect(logged.some((m) => m.includes('using its fallback'))).toBe(true);
    } finally {
      fs.rmSync(nowhere, { recursive: true, force: true });
    }
  });

  it("follows the file work, which names the server's confirmation and refusal", () => {
    expect(SERVER_GUIDE.indexOf(DESTRUCTIVE_CONFIRMATION_PART)).toBe(
      SERVER_GUIDE.indexOf(MCP_GUIDE_SECTIONS.workingWithFiles) + 1,
    );
    expect(MCP_GUIDE_SECTIONS.workingWithFiles).toMatch(
      /`userConfirmed: true`.*428 `SERVER_CONFIRMATION_REQUIRED`/,
    );
  });
});

describe('the MCP instructions', () => {
  it('name only MCP tools, server_guide first among them', () => {
    const named = toolNamesIn(rulesText);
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
      expect(rulesText).toContain(rule);
  });

  it('and the guide say to write with the hash read, and re-read on 409 (Decision 78)', () => {
    for (const text of [rulesText, guideText]) {
      expect(text).toContain('expectedSha256');
      expect(text).toMatch(/409[^.]*read it again/);
    }
  });

  it('give the upload route as the catalog declares it', () => {
    const upload = SERVER_CATALOG.byName('fileUpload');
    const prefix = upload.path.replace('*', '');
    expect(`${upload.method} ${prefix}`).toBe('PUT /api/upload/');
    expect(rulesText).toContain(`<server>${prefix}<browse path>`);
    expect(guideText).toContain(`<server>${prefix}<browse path>`);
  });
});
