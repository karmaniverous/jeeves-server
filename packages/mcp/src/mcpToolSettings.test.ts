/**
 * The MCP tool settings against the catalog: one per tool, every `*` path named `path`, `fileContent`'s fixed query valid for the entry with `maxBytes` from the config limit, and `browse`'s default `limit` a valid batch size.
 */

import { SERVER_CATALOG } from '@karmaniverous/jeeves-server-core/catalog';
import { describe, expect, it } from 'vitest';

import { MCP_TOOL_ENTRIES } from './mcpTools.js';
import { mcpToolSettings } from './mcpToolSettings.js';

const settings = mcpToolSettings({ maxTextBytes: 4096 });

/** The query schema of an entry. */
const queryOf = (name: 'browse' | 'fileContent') =>
  SERVER_CATALOG.byName(name).query;

describe('mcpToolSettings', () => {
  it('has settings for exactly the MCP tools, in their order', () => {
    expect(Object.keys(settings)).toEqual([...MCP_TOOL_ENTRIES]);
  });

  it('names the * path parameter path on the tools that address a path, and only there', () => {
    const aliased = MCP_TOOL_ENTRIES.filter(
      (name) => settings[name].inputAliases !== undefined,
    );
    expect(aliased).toEqual([
      'browse',
      'linkInfo',
      'fileContent',
      'fileImage',
      'downloadLink',
      'uploadLink',
      'fileWrite',
      'fileEdit',
      'fileCreate',
      'directoryCreate',
      'pathCopy',
      'pathMove',
      'pathRename',
      'pathDelete',
    ]);
    for (const name of aliased)
      expect(settings[name].inputAliases).toEqual({ '*': 'path' });
  });

  it('fixes fileContent to raw text, refused binaries, listed links and the config text cap', () => {
    const { fixed } = settings.fileContent;
    expect(fixed).toEqual({
      raw: '1',
      binary: 'refuse',
      links: '1',
      maxBytes: 4096,
    });
    // Every fixed value is a valid query value of the entry.
    expect(queryOf('fileContent').parse(fixed)).toMatchObject({
      raw: '1',
      binary: 'refuse',
      links: '1',
      maxBytes: 4096,
    });
  });

  it('follows the config limit', () => {
    expect(
      mcpToolSettings({ maxTextBytes: 10 }).fileContent.fixed?.['maxBytes'],
    ).toBe(10);
  });

  it('defaults browse to a batch of 100, which the caller may change', () => {
    const { defaults, fixed } = settings.browse;
    expect(defaults).toEqual({ limit: 100 });
    expect(fixed).toBeUndefined();
    expect(queryOf('browse').parse(defaults)).toMatchObject({ limit: 100 });
  });

  it('fixes and defaults nothing on the other tools', () => {
    const others = MCP_TOOL_ENTRIES.filter(
      (name) => name !== 'browse' && name !== 'fileContent',
    ).filter(
      (name) =>
        settings[name].fixed !== undefined ||
        settings[name].defaults !== undefined,
    );
    expect(others).toEqual([]);
  });
});
