/**
 * `/mcp` test helpers over jeeves' `/mcp/testing`: a connected MCP client holding an MCP key, a tool call's error read back as the route's error body, browse paths of the wire corpus, and a second server app built on the config loaded now (for settings read at startup). Test-only.
 *
 * @packageDocumentation
 */

import { mcpClient, textOf } from '@karmaniverous/jeeves/mcp/testing';
import Fastify, { type FastifyInstance } from 'fastify';

import { registerServerApp } from '../app.js';

/** A connected MCP client ({@link connectMcp}). */
export type McpTestClient = Awaited<ReturnType<typeof mcpClient>>['mcp'];

/** A tool call's result. */
export type ToolResult = Awaited<ReturnType<McpTestClient['callTool']>>;

/**
 * Headers sending an MCP key.
 *
 * @param key - The key.
 * @returns `{ authorization: 'Bearer <key>' }`.
 */
export const bearer = (key: string): Record<string, string> => ({
  authorization: `Bearer ${key}`,
});

/**
 * An MCP client connected to the app's `/mcp` with an MCP key.
 *
 * @param app - The app.
 * @param key - The MCP key.
 * @returns The client; `close()` it when done.
 */
export async function connectMcp(
  app: FastifyInstance,
  key: string,
): Promise<McpTestClient> {
  return (await mcpClient(app, { headers: bearer(key) })).mcp;
}

/** A route error as an error result carries it: `Error: HTTP <status>: <body>`. */
const ROUTE_ERROR = /^Error: HTTP (\d+): (\{.*\})$/s;

/**
 * A tool call's error result as the route's error body.
 *
 * @param result - The result.
 * @returns `{ statusCode, code, message }` of a route error, `{ message }`
 *   of any other error result (the text), or undefined when the call
 *   succeeded.
 */
export function routeErrorOf(
  result: ToolResult,
): { statusCode?: number; code?: string; message?: string } | undefined {
  if (result.isError !== true) return undefined;
  const text = textOf(result);
  const match = ROUTE_ERROR.exec(text);
  if (!match) return { message: text };
  return JSON.parse(match[2]) as { statusCode: number; code?: string };
}

/**
 * A browse path under the wire content root, as an MCP tool takes it.
 *
 * @param rootUrl - The wire app's `rootUrl` (`/…`).
 * @param rel - Path relative to the content root.
 * @returns The browse path, without a leading slash.
 */
export const browsePathOf = (rootUrl: string, rel: string): string =>
  `${rootUrl.replace(/^\/+/, '')}/${rel}`;

/**
 * A second server app built on the config loaded now (`registerServerApp`,
 * no SPA), so settings `/mcp` reads at startup take this config's values.
 *
 * @returns The ready app; `close()` it when done.
 */
export async function buildServerApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: 'silent' } });
  await registerServerApp(app);
  await app.ready();
  return app;
}
