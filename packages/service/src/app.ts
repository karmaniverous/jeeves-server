/**
 * Everything jeeves-server registers on its Fastify app, in order: plugins, the response-header hook, the error handler, every route, `/mcp` (with its CORS) and (when the client is built) the SPA. `server.ts` and the wire harness both build the app here.
 *
 * @packageDocumentation
 */

import cookie from '@fastify/cookie';
import { registerErrorHandlers } from '@karmaniverous/jeeves/fastify';
import type { FastifyInstance } from 'fastify';

import { registerApiRoutes } from './api/routes.js';
import { getConfig } from './config/index.js';
import { registerServerMcp } from './mcp/mcpEndpoint.js';
import { createServerHandlers } from './routes/api/index.js';
import { MCP_CORS, registerWithCors } from './routes/cors.js';
import { goRoute } from './routes/go.js';
import { googleSignInRoute } from './routes/googleSignIn.js';
import { magicCallbackRoute } from './routes/magicCallback.js';
import { magicVerifyRoute } from './routes/magicVerify.js';
import { oauthRoute } from './routes/oauth.js';
import {
  OAUTH2_CORS,
  oauth2EndpointRoutes,
  oauth2PageRoutes,
} from './routes/oauth2/index.js';
import { pathRoute } from './routes/path/index.js';
import { registerSpa } from './routes/spa.js';
import { staticRoutes } from './routes/static.js';
import { serviceProbe } from './routes/status.js';
import { configureRenderPool } from './services/renderPool.js';
import { denyFramingOfPages } from './util/frameDeny.js';

/** Options for {@link registerServerApp}. */
export interface ServerAppOptions {
  /** Directory of the built client; the SPA is registered only when set. */
  clientDir?: string;
}

/**
 * Register jeeves-server's plugins, hooks, error handler and routes.
 *
 * @remarks
 * Every catalog entry is registered from `SERVER_CATALOG`
 * (`api/routes.ts`) in a child plugin whose access hook
 * (`api/accessHook.ts`) enforces the entry's access class; browser routes
 * keep their own gate (`resolveSpaAccess`).
 *
 * Errors (#315): `registerErrorHandlers` answers every JSON route with
 * Fastify's standard error body, logging through the app's own (pino)
 * logger: a `defineError` error (`api/errors.ts`) or a Fastify 4xx keeps
 * its status, code and message, anything else is a masked 500. Browser
 * routes send their own HTML pages and redirects.
 *
 * @param fastify - A new Fastify app.
 * @param options - Where the built client is.
 */
export async function registerServerApp(
  fastify: FastifyInstance,
  options: ServerAppOptions = {},
): Promise<void> {
  await fastify.register(cookie);

  // X-Robots-Tag on all responses: invisible to search engines.
  fastify.addHook('onSend', async (_request, reply) => {
    void reply.header('X-Robots-Tag', 'noindex, nofollow');
  });

  registerErrorHandlers(fastify, { logger: fastify.log });

  // One pool of local diagram renders, sized once at startup (T27c).
  configureRenderPool(getConfig().diagrams.render.maxConcurrent);

  await registerApiRoutes(fastify, { handlers: createServerHandlers() });
  // On the root app, outside the catalog scope (its access hook fails
  // closed on routes that are no catalog entry), in a scope that answers
  // CORS requests on /mcp, and on the OAuth discovery, token and revoke
  // endpoints while the authorization server runs (spec 3.19 §6.8).
  await registerWithCors(fastify, [MCP_CORS, ...OAUTH2_CORS], async (scope) => {
    registerServerMcp(scope);
    await scope.register(oauth2EndpointRoutes);
  });
  await fastify.register(serviceProbe);
  await fastify.register(staticRoutes);
  // The server-rendered pages (sign-in, magic link, OAuth callback, and
  // the authorization server's authorize and consent pages, after
  // sign-in and before /go) refuse framing (Decision 79); the hook is
  // scoped to them.
  await fastify.register(async (pages) => {
    pages.addHook('onSend', denyFramingOfPages);
    await pages.register(googleSignInRoute);
    await pages.register(magicCallbackRoute);
    await pages.register(magicVerifyRoute);
    await pages.register(oauthRoute);
    await pages.register(oauth2PageRoutes);
  });
  await fastify.register(goRoute);
  await fastify.register(pathRoute);

  if (options.clientDir) await registerSpa(fastify, options.clientDir);
}
