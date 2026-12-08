/**
 * Test harness for the authorization server (spec 3.19 row S1b): the MCP wire app with `authorizationServer` enabled over a grant folder in the wire's temp dir, started, and grants with their tokens created directly, without the `/oauth2/*` routes (`oauth2Client.ts` drives those). Rewrites the wire config file and reloads it. Test-only.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import type { Permission } from '@karmaniverous/jeeves-server-core';

import { getConfig, initConfig } from '../config/index.js';
import { createGrant } from '../services/authorizationServer/grants.js';
import {
  type ActiveAuthorizationServer,
  activeAuthorizationServer,
  startAuthorizationServer,
  stopAuthorizationServer,
} from '../services/authorizationServer/runtime.js';
import { WIRE_EMAILS } from '../test/wire/wireFixture.js';
import type { McpWire } from './mcpWire.js';

/** The `client_id` of the test client. */
export const TEST_CLIENT_ID = 'https://client.example/oauth/client.json';

/**
 * Patch the loaded config file and reload it.
 *
 * @param patch - Top-level keys to set.
 */
export function patchConfig(patch: Record<string, unknown>): void {
  const configPath = getConfig().configPath;
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<
    string,
    unknown
  >;
  fs.writeFileSync(configPath, JSON.stringify({ ...config, ...patch }));
  initConfig(configPath);
}

/**
 * Enable the authorization server on the MCP wire (after `mcp.apply()`)
 * and start it over an empty grant folder.
 *
 * @param mcp - The MCP wire.
 * @param settings - More `authorizationServer` settings.
 * @returns The running authorization server.
 */
export async function enableAuthorizationServer(
  mcp: McpWire,
  settings: Record<string, unknown> = {},
): Promise<ActiveAuthorizationServer> {
  const grantDir = path.join(mcp.wire.dir, 'grants');
  fs.rmSync(grantDir, { recursive: true, force: true });
  patchConfig({
    authorizationServer: { enabled: true, grantDir, ...settings },
  });
  await startAuthorizationServer(getConfig());
  const as = activeAuthorizationServer(getConfig());
  if (!as) throw new Error('authorization server did not start');
  return as;
}

/** Stop the authorization server and reload the MCP config. */
export function disableAuthorizationServer(mcp: McpWire): void {
  stopAuthorizationServer();
  mcp.apply();
}

/**
 * A grant of a wire insider for the test client, with its tokens.
 *
 * @param as - The running authorization server.
 * @param permission - Its level.
 * @param insider - Whose (default the admin).
 * @param now - When it is created (ms).
 * @returns The grant and its tokens.
 */
export const grantFor = (
  as: ActiveAuthorizationServer,
  permission: Permission,
  insider: string = WIRE_EMAILS.admin,
  now: number = Date.now(),
) =>
  createGrant(
    as,
    {
      insider,
      clientId: TEST_CLIENT_ID,
      clientName: 'Test client',
      resource: 'mcp',
      permission,
    },
    now,
  );
