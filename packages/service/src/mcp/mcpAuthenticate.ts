/**
 * `/mcp`'s front door (Decisions 32, 47, 59; spec 3.19 §5.3): admits a request only on a valid MCP key, or a live access token for the `mcp` resource, sent as `Authorization: Bearer`, and refuses one that also carries the session cookie or `X-API-Key`, so a browser session or a machine key never runs tools. Reads the running config; throws `SERVER_UNAUTHORIZED`, with the bearer challenge while the authorization server runs (spec 3.19 §6.3).
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';

import { INVALID_BEARER_ERROR } from '../api/accessHook.js';
import { bearerToken, resolveBearerIdentity } from '../auth/bearer.js';
import { COOKIE_NAME } from '../auth/session.js';
import { getConfig } from '../config/index.js';
import { unauthorizedFor } from '../services/authorizationServer/challenge.js';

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
  const config = getConfig();
  const token = bearerToken(headers.authorization);
  // Every 401 carries the bearer challenge while the authorization server
  // runs (spec 3.19 §6.3), naming invalid_token when a token was sent.
  const refuse = (message: string) =>
    unauthorizedFor(config, 'mcp', token !== undefined, message);
  const cookies = request.cookies as Record<string, string> | undefined;
  if (cookies?.[COOKIE_NAME] !== undefined) throw refuse(MCP_COOKIE_ERROR);
  if (headers['x-api-key'] !== undefined) throw refuse(MCP_API_KEY_ERROR);
  if (token === undefined) throw refuse(MCP_KEY_REQUIRED_ERROR);
  if (!resolveBearerIdentity(config, token, 'mcp'))
    throw refuse(INVALID_BEARER_ERROR);
}
