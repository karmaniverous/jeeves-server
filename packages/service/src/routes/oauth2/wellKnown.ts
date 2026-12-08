/**
 * The discovery documents (spec 3.19 §6.1, §6.2): `GET /.well-known/oauth-authorization-server` and `GET /.well-known/oauth-protected-resource/mcp`, without auth, `Cache-Control: public, max-age=300`, built from the running config on each request so a reload that changes `publicUrl` or turns the server off is seen at once (404 while it isn't running). Reads config.
 *
 * @packageDocumentation
 */

import type { FastifyInstance, FastifyReply } from 'fastify';

import { NotFound } from '../../api/errors.js';
import { getConfig } from '../../config/index.js';
import type { RuntimeConfig } from '../../config/types.js';
import {
  authorizationServerMetadata,
  issuerOf,
  protectedResourceMetadata,
} from '../../services/authorizationServer/metadata.js';
import {
  type Resource,
  resourceById,
} from '../../services/authorizationServer/resources.js';
import { activeAuthorizationServer } from '../../services/authorizationServer/runtime.js';
import { NOT_RUNNING_ERROR } from './token.js';

/** Where the authorization-server metadata is served. */
export const AS_METADATA_PATH = '/.well-known/oauth-authorization-server';

/** Where `/mcp`'s protected-resource metadata is served. */
export const MCP_METADATA_PATH = '/.well-known/oauth-protected-resource/mcp';

/** How long a client may cache a document (seconds, spec §6.1). */
const MAX_AGE_SECONDS = 300;

/**
 * Send a discovery document.
 *
 * @param reply - The reply.
 * @param document - The document.
 * @returns The sent reply.
 */
const sendDocument = (reply: FastifyReply, document: object): FastifyReply =>
  reply
    .header('cache-control', `public, max-age=${String(MAX_AGE_SECONDS)}`)
    .type('application/json; charset=utf-8')
    .send(document);

/**
 * The issuer and `/mcp` while the authorization server is running.
 *
 * @returns Them, with the running config.
 * @throws `SERVER_NOT_FOUND` (404) while it isn't running.
 */
function running(): { config: RuntimeConfig; issuer: string; mcp: Resource } {
  const config = getConfig();
  const issuer = issuerOf(config);
  const mcp = resourceById(config, 'mcp');
  if (!activeAuthorizationServer(config) || !issuer || !mcp)
    throw new NotFound(NOT_RUNNING_ERROR);
  return { config, issuer, mcp };
}

/**
 * Register the discovery routes.
 *
 * @param app - The OAuth endpoints' scope.
 */
export function registerWellKnownRoutes(app: FastifyInstance): void {
  app.get(AS_METADATA_PATH, async (_request, reply) =>
    sendDocument(reply, authorizationServerMetadata(running().issuer)),
  );
  app.get(MCP_METADATA_PATH, async (_request, reply) => {
    const { config, issuer, mcp } = running();
    return sendDocument(reply, protectedResourceMetadata(config, issuer, mcp));
  });
}
