/**
 * `/mcp`'s front door (Decisions 32, 47, 59; spec 3.19 §5.3): admits a request only on a valid MCP key, or a live access token for the `mcp` resource, sent as `Authorization: Bearer`, and refuses one that also carries the session cookie or `X-API-Key`, so a browser session or a machine key never runs tools. Reads the running config; throws `SERVER_UNAUTHORIZED`.
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';

import { INVALID_BEARER_ERROR } from '../api/accessHook.js';
import { Unauthorized } from '../api/errors.js';
import { bearerToken, resolveBearerIdentity } from '../auth/bearer.js';
import { COOKIE_NAME } from '../auth/session.js';
import { getConfig } from '../config/index.js';

/** Message of 401 for a request with no bearer header. */
export const MCP_KEY_REQUIRED_ERROR =
  '/mcp needs an MCP key, sent as Authorization: Bearer <key>';

/** Message of 401 for a request carrying the session cookie. */
export const MCP_COOKIE_ERROR =
  '/mcp refuses a session cookie; send only an MCP key, as Authorization: Bearer <key>';

/** Message of 401 for a request carrying `X-API-Key`. */
export const MCP_API_KEY_ERROR =
  '/mcp refuses X-API-Key; send only an MCP key, as Authorization: Bearer <key>';

/**
 * Admit a `/mcp` request, or refuse it.
 *
 * @param request - The request (its cookies parsed by `@fastify/cookie`).
 * @throws `SERVER_UNAUTHORIZED` (401) for the session cookie, `X-API-Key`,
 *   no bearer header, or a bearer token that is neither an insider's MCP
 *   key nor a live access token for `/mcp`.
 */
export function authenticateMcp(request: FastifyRequest): void {
  const { headers } = request;
  const cookies = request.cookies as Record<string, string> | undefined;
  if (cookies?.[COOKIE_NAME] !== undefined)
    throw new Unauthorized(MCP_COOKIE_ERROR);
  if (headers['x-api-key'] !== undefined)
    throw new Unauthorized(MCP_API_KEY_ERROR);
  const token = bearerToken(headers.authorization);
  if (token === undefined) throw new Unauthorized(MCP_KEY_REQUIRED_ERROR);
  if (!resolveBearerIdentity(getConfig(), token, 'mcp'))
    throw new Unauthorized(INVALID_BEARER_ERROR);
}
