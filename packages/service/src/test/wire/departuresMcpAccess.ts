/**
 * Wire departures of 3.22's MCP access (Design 8): `mcp.scopes` is retired, so the running config, as `GET /config` and `POST /config/apply` show it to an administrator, no longer carries it. Pure data.
 *
 * @packageDocumentation
 */

import type { WireDeparture } from './departuresCommon.js';

/**
 * A reply that shows the running config.
 *
 * @param recordSha256 - SHA-256 of the new normalised record.
 * @returns The departure.
 */
const configReply = (recordSha256: string): WireDeparture => ({
  before: 'The config in the reply held `mcp.scopes` (null when unset).',
  allowedBy:
    'jeeves-server 3.22.0 spec, Design 8: over MCP the scopes of the insider alone decide, and `mcp.scopes` is retired (Decisions 214, 215)',
  status: 200,
  recordSha256,
  guides: ['3.22'],
});

/** The replies that show the config. */
export const MCP_ACCESS_DEPARTURES: Readonly<Record<string, WireDeparture>> = {
  'config session': configReply(
    'b071036819953aee74127da77819b8ecab51d90038cc046034b5fb59a55436dd',
  ),
  'configApply unknown key': configReply(
    'd725d301a990de2a2c03b72c8f5a7fd6750cd7ec4b287d665e20ddb018f36f09',
  ),
  'configApply valid patch (temp config)': configReply(
    '8162c2084338f57ea6bec194a4b3b81a24f26d9a5e3c1513ce437a0db6761962',
  ),
};
