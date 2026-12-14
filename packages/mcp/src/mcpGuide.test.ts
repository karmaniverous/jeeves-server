/**
 * The texts jeeves-server's MCP endpoint gives MCP clients (next-mcp.md, Instructions and skill; Decision 72), evaluated as a client plugin's build would: the guide lists exactly the MCP tool set and names no other tool, its paths, access and errors are written for an MCP key (no admin routes, no plugin key), it carries jeeves' platform part on destructive calls, and the instructions name only real tools and upload through an upload link, the guide naming the upload route as the catalog declares it.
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
import {
  CONFIG_LIMIT_DEFAULTS,
  FILE_EDIT_BODY_LIMIT,
  FIND_MAX_MATCHES,
  FIND_TEXT_MAX_CHARS,
  searchBodySchema,
  searchResultSchema,
  SERVER_CATALOG,
} from '@karmaniverous/jeeves-server-core/catalog';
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
  it('is twenty-three tools, each a catalog entry', () => {
    expect(MCP_TOOL_ENTRIES).toHaveLength(23);
    expect(new Set(MCP_TOOL_NAMES).size).toBe(23);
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

describe("the guide's search section", () => {
  const section = MCP_GUIDE_SECTIONS.search;

  /** The `code` words of the section. */
  const coded = new Set(
    [...section.matchAll(/`([A-Za-z_]+)`/g)].map((m) => m[1]),
  );

  it('comes after the tool table and before the file work', () => {
    expect(SERVER_GUIDE.indexOf(section)).toBe(
      SERVER_GUIDE.indexOf(MCP_GUIDE_SECTIONS.tools) + 1,
    );
    expect(SERVER_GUIDE.indexOf(MCP_GUIDE_SECTIONS.workingWithFiles)).toBe(
      SERVER_GUIDE.indexOf(section) + 1,
    );
  });

  it('names the search inputs and result fields the catalog declares', () => {
    for (const input of ['limit', 'filter'])
      expect(Object.keys(searchBodySchema.shape)).toContain(input);
    for (const field of ['browsePath', 'chunks', 'mtime', 'metadata'])
      expect(Object.keys(searchResultSchema.shape)).toContain(field);
    for (const word of [
      'limit',
      'filter',
      'browsePath',
      'chunks',
      'mtime',
      'metadata',
      'score',
    ])
      expect(coded).toContain(word);
    expect(
      Object.keys(searchResultSchema.shape.chunks.element.shape),
    ).toContain('score');
  });

  it("gives the limit's default as the catalog describes it", () => {
    expect(searchBodySchema.shape.limit.description).toContain('default 20');
    expect(section).toContain('`limit` counts files (default 20)');
  });

  it('names both search tools and the error of a search that is down', () => {
    expect(toolNamesIn(section)).toEqual(
      expect.arrayContaining(['server_search', 'server_search_facets']),
    );
    expect(MCP_GUIDE_SECTIONS.errors).toContain('SERVER_WATCHER_UNAVAILABLE');
    expect(section).toContain('502 `SERVER_WATCHER_UNAVAILABLE`');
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

  it('and the guide give the flow for a partial change: find, a ranged read, server_file_edit (Decisions 99, 101)', () => {
    expect(rulesText).toContain(
      'find the place (server_file_content with find), read the lines around it (startLine, lineCount), then call server_file_edit',
    );
    expect(guideText).toContain(
      'find the place (`find`), read the lines around it (`startLine`, `lineCount`), then send `edits`',
    );
    // Recommended over a whole-file write for a partial change.
    expect(guideText).toMatch(
      /To change part of a file, use `server_file_edit`[\s\S]*`server_file_write` replaces the whole text[^.]*: use it only when/,
    );
    expect(rulesText).toMatch(/Use server_file_write only to replace a whole/);
  });

  it('state the limits the catalog has for find and server_file_edit', () => {
    expect(guideText).toContain(`up to ${String(FIND_MAX_MATCHES)} of them`);
    expect(guideText).toContain(
      `${String(FIND_TEXT_MAX_CHARS)} characters of it around the match`,
    );
    expect(guideText).toContain(
      `at most ${String(FILE_EDIT_BODY_LIMIT / 1024 / 1024)} MiB of edits`,
    );
    expect(guideText).toContain(
      `${String(CONFIG_LIMIT_DEFAULTS.filesTextMaxMb)} MiB by default`,
    );
  });

  it('upload through an upload link, never with the MCP key in a command (#359)', () => {
    const upload = SERVER_CATALOG.byName('fileUpload');
    const prefix = upload.path.replace('*', '');
    expect(`${upload.method} ${prefix}`).toBe('PUT /api/upload/');
    expect(rulesText).toContain('call server_upload_link');
    expect(rulesText).toContain('curl -T <file> "<url>"');
    expect(rulesText).not.toContain('Bearer');
    expect(guideText).toContain(`<server>${prefix}<browse path>`);
    expect(guideText).toContain('curl -T <file> "<url>"');
  });
});

describe('a caller connected by OAuth (spec 3.19 §8.3, Decisions 141, 146)', () => {
  it.each([
    ['instructions', () => rulesText],
    ['guide', () => guideText],
  ])(
    'the %s name the three levels, say a 403 naming a permission means reconnect, not retry, and name via',
    (_name, text) => {
      for (const level of ['read', 'write', 'destructive'])
        expect(text()).toContain(level);
      expect(text()).toMatch(/403 `?SERVER_FORBIDDEN`? naming[^.]*permission/);
      expect(text()).toMatch(/reconnect[^.]*(permission)[^.]*/);
      expect(text()).toMatch(/not retry|Don't retry/);
      expect(text()).toMatch(/via[^.]*grant/);
    },
  );

  it('the guide says every tool is listed whatever the level, and a grant names its app and level', () => {
    expect(guideText).toContain('The tool list is the same for every caller');
    expect(guideText).toMatch(
      /a grant names its app \(`client`\) and `permission`/,
    );
  });

  it("the guide says a grant's download and upload links end with it, not with the MCP key", () => {
    expect(guideText).toContain('also ends when its grant does');
    expect(guideText).toMatch(
      /upload link[\s\S]*One minted with an MCP key ends when the key is rotated[^.]*; one minted by an app connected by OAuth ends when its grant does/,
    );
  });
});
