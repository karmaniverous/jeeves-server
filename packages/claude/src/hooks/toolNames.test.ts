import { describe, expect, it } from 'vitest';

import {
  actsOnTool,
  endAnchored,
  isOwnTool,
  matchesTool,
  ownToolName,
  toolMention,
  type ToolNameContext,
  toolPrefixes,
} from './toolNames.js';

const plugin = 'jeeves-example-com';
const LOCAL =
  'mcp__plugin_jeeves-example-com_jeeves-example-com__server_search';
const CONNECTOR = 'mcp__jeeves-example-com__server_search';
const RENAMED = 'mcp__claude_ai_Jeeves__server_search';
const OTHER_INSTANCE =
  'mcp__plugin_jeeves-other-org_jeeves-other-org__server_search';
const NOT_JEEVES = 'mcp__github__search_code';

const local: ToolNameContext = { plugin, remote: false, ownNameSeen: false };
const cloud: ToolNameContext = { plugin, remote: true, ownNameSeen: false };
const cloudSeen: ToolNameContext = { ...cloud, ownNameSeen: true };

describe('toolPrefixes', () => {
  it("derives both prefixes from the plugin's name", () => {
    expect(toolPrefixes(plugin)).toEqual({
      local: 'mcp__plugin_jeeves-example-com_jeeves-example-com__',
      connector: 'mcp__jeeves-example-com__',
    });
  });
});

describe('isOwnTool', () => {
  it.each([
    [LOCAL, true],
    [CONNECTOR, true],
    [RENAMED, false],
    [OTHER_INSTANCE, false],
    ['mcp__jeeves-example-com__not_a_server_tool', false],
    ['Grep', false],
  ])('%s: %s', (name, own) => {
    expect(isOwnTool(name, plugin)).toBe(own);
  });
});

describe('actsOnTool', () => {
  it.each<[string, ToolNameContext, boolean]>([
    [LOCAL, local, true],
    [CONNECTOR, local, true],
    [RENAMED, local, false],
    [OTHER_INSTANCE, local, false],
    [RENAMED, cloud, true],
    [OTHER_INSTANCE, cloud, true],
    [NOT_JEEVES, cloud, false],
    [RENAMED, cloudSeen, false],
    [CONNECTOR, cloudSeen, true],
  ])('%s, remote and seen as given: %s', (name, context, acts) => {
    expect(actsOnTool(name, context)).toBe(acts);
  });
});

describe('endAnchored and matchesTool', () => {
  it('matches the end of the name, whatever the prefix', () => {
    const search = endAnchored('server_search');
    expect(search.test(LOCAL)).toBe(true);
    expect(search.test(RENAMED)).toBe(true);
    expect(search.test(`${LOCAL}_facets`)).toBe(false);
    expect(search.source).toBe('__server_search$');
  });

  it('matches an alternation', () => {
    const paths = endAnchored('server_path_(delete|move|rename)');
    expect(paths.test('mcp__x__server_path_move')).toBe(true);
    expect(paths.test('mcp__x__server_path_copy')).toBe(false);
  });

  it('needs both the match and the own-name rule', () => {
    const search = endAnchored('server_search');
    expect(matchesTool(LOCAL, search, local)).toBe(true);
    expect(matchesTool(OTHER_INSTANCE, search, local)).toBe(false);
    expect(matchesTool(`${LOCAL}_facets`, search, local)).toBe(false);
  });
});

describe('ownToolName', () => {
  it('gives the local name locally', () => {
    expect(ownToolName('server_search', local)).toBe(LOCAL);
  });

  it("gives the connector's name in a cloud session once it was seen", () => {
    expect(ownToolName('server_search', cloudSeen)).toBe(CONNECTOR);
  });

  it('gives none in a cloud session before it was seen', () => {
    expect(ownToolName('server_search', cloud)).toBeNull();
  });
});

describe('toolMention', () => {
  it('names a known tool in full', () => {
    expect(toolMention('server_search', local, 'J (j.example)')).toBe(
      `\`${LOCAL}\``,
    );
  });

  it('names the bare tool on the instance until its name is known', () => {
    expect(toolMention('server_search', cloud, 'J (j.example)')).toBe(
      '`server_search` on J (j.example)',
    );
  });
});
