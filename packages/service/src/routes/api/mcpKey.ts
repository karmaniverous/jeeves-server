/**
 * `mcpKey` (`GET /api/mcp-key`), `mcpKeyCreate` (`POST /api/mcp-key`) and `mcpKeyRotate` (`POST /api/mcp-key/rotate`) (Decisions 33, 35; next-mcp.md, MCP page): the calling insider's MCP key, its creation on first use (from the page, never on a plain page load) and its rotation. A browser session only (`sessionOnly`), so a leaked MCP key can never fetch or replace itself; every reply is `Cache-Control: no-store` and names the public `/mcp` URL (null when no public origin is known).
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';

import { Forbidden } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { SESSION_REQUIRED_ERROR } from '../../api/identityAccess.js';
import { getConfig } from '../../config/index.js';
import {
  createMcpKey,
  type McpKeyState,
  readMcpKey,
  rotateMcpKey,
} from '../../services/mcpKeys.js';
import { getPublicOrigin } from '../../util/publicOrigin.js';

/** Never cached: the reply carries a credential. */
const NO_STORE = { 'cache-control': 'no-store' };

/**
 * The calling insider's email. `sessionOnly` admits nothing else; checked
 * again, as the key belongs to this identity.
 *
 * @param request - The request.
 * @returns The session's email.
 * @throws `SERVER_FORBIDDEN` for any other identity.
 */
function sessionEmail(request: FastifyRequest): string {
  const identity = request.access?.identity;
  if (identity?.kind !== 'session' || !identity.email)
    throw new Forbidden(SESSION_REQUIRED_ERROR);
  return identity.email;
}

/**
 * The reply: the key state, the public `/mcp` URL, `no-store`.
 *
 * @param request - The request (the public origin).
 * @param state - The key state.
 * @returns The handler result.
 */
function reply<K extends string | null, C extends string | null>(
  request: FastifyRequest,
  state: { key: K; createdAt: C },
) {
  const origin = getPublicOrigin(getConfig(), request);
  return ok({ ...state, url: origin ? `${origin}/mcp` : null }, NO_STORE);
}

/**
 * A created or rotated key, which always has a value.
 *
 * @param state - The key state after the write.
 * @returns The key and its time, non-null.
 * @throws When the reloaded config has no key (a failed reload).
 */
function issued(state: McpKeyState): { key: string; createdAt: string } {
  if (state.key === null || state.createdAt === null)
    throw new Error('MCP key missing after the config write');
  return { key: state.key, createdAt: state.createdAt };
}

/** The MCP-key handlers. */
export const mcpKeyHandlers: HandlersFor<
  'mcpKey' | 'mcpKeyCreate' | 'mcpKeyRotate'
> = {
  mcpKey: (_input, request) =>
    Promise.resolve(reply(request, readMcpKey(sessionEmail(request)))),
  mcpKeyCreate: async (_input, request) =>
    reply(request, issued(await createMcpKey(sessionEmail(request)))),
  mcpKeyRotate: async (_input, request) =>
    reply(request, issued(await rotateMcpKey(sessionEmail(request)))),
};
