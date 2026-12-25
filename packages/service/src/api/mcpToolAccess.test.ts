/**
 * The MCP contract (`@karmaniverous/jeeves-server-mcp`) against the access model: every tool's entry admits an MCP key or is public, the guide names every other route that admits the key, and it says which tools need no key, so what it tells an agent about access is what the server does.
 */

import { toToolName } from '@karmaniverous/jeeves/catalog';
import { SERVER_CATALOG } from '@karmaniverous/jeeves-server-core';
import {
  MCP_TOOL_ENTRIES,
  MCP_TOOL_PREFIX,
} from '@karmaniverous/jeeves-server-mcp';
import { expect, it } from 'vitest';

import { serverGuide } from '../services/mcpContent.js';
import { ROUTE_ACCESS, routeAccess } from './routeAccess.js';

const guideText = await serverGuide({
  info: () => undefined,
  warn: () => undefined,
});

const tools: readonly string[] = MCP_TOOL_ENTRIES;
const names = Object.keys(ROUTE_ACCESS) as (keyof typeof ROUTE_ACCESS)[];

it('admits an MCP key on every MCP tool, or needs no credential', () => {
  const refused = MCP_TOOL_ENTRIES.filter((name) => {
    const access = routeAccess(name);
    return access.class !== 'public' && access.resource !== 'mcp';
  });
  expect(refused).toEqual([]);
});

it('names in the guide every other route an MCP key may call', () => {
  const unnamed = names
    .filter(
      (name) => routeAccess(name).resource === 'mcp' && !tools.includes(name),
    )
    .map((name) => SERVER_CATALOG.byName(name).path.replace(/\*|:\w+$/, ''))
    .filter((prefix) => !guideText.includes(`<server>${prefix}`));
  expect(unnamed).toEqual([]);
});

it('says which tools need no key', () => {
  const publicTools = MCP_TOOL_ENTRIES.filter(
    (name) => routeAccess(name).class === 'public',
  ).map((name) => `\`${toToolName(MCP_TOOL_PREFIX, name)}\``);
  expect(publicTools.length).toBeGreaterThan(0);
  const access = guideText.slice(guideText.indexOf('## Access'));
  expect(access).toContain(`${publicTools.join(' and ')} need none`);
});
