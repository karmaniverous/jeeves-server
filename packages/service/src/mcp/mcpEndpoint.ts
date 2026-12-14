/**
 * The `/mcp` endpoint (Decisions 32, 34, 47, 53, 72, 81, 82): jeeves' `registerMcpEndpoint` on the root app, outside the catalog scope, over `MCP_TOOL_ENTRIES` with their settings from config at startup, admitting only an MCP key or an access token for it, from the browser origins `mcp.allowedOrigins` allows (any by default, Decision 149), forwarding only `authorization`, with the instructions and the skill resource evaluated at runtime. Registers routes; reads config once.
 *
 * @packageDocumentation
 */

import { registerMcpEndpoint } from '@karmaniverous/jeeves/mcp';
import { SERVER_CATALOG } from '@karmaniverous/jeeves-server-core';
import {
  MCP_SKILL,
  MCP_TOOL_PREFIX,
  mcpToolSettings,
} from '@karmaniverous/jeeves-server-mcp';
import type { FastifyInstance } from 'fastify';

import { getConfig } from '../config/index.js';
import { serverGuide, serverRules } from '../services/mcpContent.js';
import { packageVersion } from '../util/packageVersion.js';
import { authenticateMcp } from './mcpAuthenticate.js';
import { mcpBodyLimit } from './mcpBodyLimit.js';

/** The caller headers a tool call carries: the MCP key, nothing else. */
export const MCP_FORWARDED_HEADERS = ['authorization'] as const;

/**
 * Register `/mcp` on the app.
 *
 * @remarks
 * Call it on the root app, after the catalog routes: each tool call reaches
 * its route through `app.inject`, where the access hook checks the MCP key
 * again. The tool settings, image cap and body limit are read from the
 * config loaded now; `authenticate` reads the running config per request.
 *
 * @param app - The app.
 */
export function registerServerMcp(app: FastifyInstance): void {
  const config = getConfig();
  registerMcpEndpoint(app, {
    name: 'jeeves-server',
    version: packageVersion,
    catalog: SERVER_CATALOG,
    prefix: MCP_TOOL_PREFIX,
    tools: mcpToolSettings({ maxTextBytes: config.mcp.maxTextBytes }),
    maxImageBytes: config.mcp.maxImageBytes,
    bodyLimit: mcpBodyLimit(config.files.createBase64MaxBytes),
    credentialHeaders: MCP_FORWARDED_HEADERS,
    authenticate: authenticateMcp,
    // Any browser origin by default: /mcp takes only a bearer token, never
    // the session cookie (Decision 149).
    allowedOrigins: config.mcp.allowedOrigins,
    // Read per call, so a config reload reaches the next client.
    instructions: () => serverRules(app.log, getConfig()),
    skill: { ...MCP_SKILL, text: () => serverGuide(app.log, getConfig()) },
  });
}
