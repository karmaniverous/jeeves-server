/**
 * The authorization server's routes (spec 3.19 §8.2; Decisions 126, 132, 157), outside the catalog, in two plugins. The pages (`/oauth2/authorize`, its continue page and the consent `POST`) sit with the sign-in pages, refuse framing and send no CORS headers. The endpoints clients call from anywhere (the two discovery documents, `/oauth2/token`, `/oauth2/revoke`) sit with `/mcp` in its CORS scope, and answer CORS requests while the authorization server is running ({@link OAUTH2_CORS}). Each route answers 404 while it isn't. Registers routes.
 *
 * @packageDocumentation
 */

import type { FastifyInstance } from 'fastify';

import { getConfig } from '../../config/index.js';
import { activeAuthorizationServer } from '../../services/authorizationServer/runtime.js';
import type { CorsPath } from '../cors.js';
import { registerAuthorizeRoutes } from './authorize.js';
import { registerConsentRoute } from './consent.js';
import { acceptFormBodies } from './forms.js';
import { registerRevokeRoute, REVOKE_PATH } from './revoke.js';
import { registerTokenRoute, TOKEN_PATH } from './token.js';
import {
  AS_METADATA_PATH,
  MCP_METADATA_PATH,
  registerWellKnownRoutes,
} from './wellKnown.js';

/** Whether the authorization server is running under the running config. */
const running = (): boolean =>
  activeAuthorizationServer(getConfig()) !== undefined;

/** A discovery document's CORS (spec §6.8): `GET`, simple headers only. */
const documentCors = (path: string): CorsPath => ({
  path,
  methods: ['GET', 'OPTIONS'],
  allowedHeaders: [],
  exposedHeaders: [],
  when: running,
});

/** A form endpoint's CORS (spec §6.8): `POST`, `Content-Type`. */
const endpointCors = (path: string): CorsPath => ({
  path,
  methods: ['POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type'],
  exposedHeaders: [],
  when: running,
});

/** The OAuth endpoints that answer CORS requests while running. */
export const OAUTH2_CORS: readonly CorsPath[] = [
  documentCors(AS_METADATA_PATH),
  documentCors(MCP_METADATA_PATH),
  endpointCors(TOKEN_PATH),
  endpointCors(REVOKE_PATH),
];

/**
 * The pages: authorize, continue and consent (in the pages' scope).
 *
 * @param app - Its own scope (it reads form bodies only).
 */
export async function oauth2PageRoutes(app: FastifyInstance): Promise<void> {
  await Promise.resolve();
  acceptFormBodies(app);
  registerAuthorizeRoutes(app);
  registerConsentRoute(app);
}

/**
 * The endpoints: discovery, token and revoke (in `/mcp`'s CORS scope).
 *
 * @param app - Its own scope (it reads form bodies only).
 */
export async function oauth2EndpointRoutes(
  app: FastifyInstance,
): Promise<void> {
  await Promise.resolve();
  acceptFormBodies(app);
  registerWellKnownRoutes(app);
  registerTokenRoute(app);
  registerRevokeRoute(app);
}
