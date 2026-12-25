/**
 * Wire departures of 3.22's MCP access (Design 8): `mcp.scopes` is retired, so the running config, as `GET /config` and `POST /config/apply` show it to an administrator, no longer carries it. Pure data.
 *
 * @packageDocumentation
 */

import type { WireDeparture } from './departuresCommon.js';

/**
 * A reply that shows the running config.
 *
 * @param retired - Where the reply held `mcp.scopes`.
 * @returns The departure.
 */
const configReply = (retired: string): WireDeparture => ({
  before: 'The config in the reply held `mcp.scopes` (null when unset).',
  allowedBy:
    'jeeves-server 3.22.0 spec, Design 8: over MCP the scopes of the insider alone decide, and `mcp.scopes` is retired (Decisions 214, 215)',
  status: 200,
  retired: [retired],
  guides: ['3.22'],
});

/** The replies that show the config. */
export const MCP_ACCESS_DEPARTURES: Readonly<Record<string, WireDeparture>> = {
  'config session': configReply('mcp.scopes'),
  'configApply unknown key': configReply('config.mcp.scopes'),
  'configApply valid patch (temp config)': configReply('config.mcp.scopes'),
};
