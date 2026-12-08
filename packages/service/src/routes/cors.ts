/**
 * CORS for the endpoints browser-based clients call from another origin (spec 3.19 §6.8, Decision 157): `@fastify/cors` with a delegator that answers only the paths it is given (in 3.19, `/mcp` always, and the OAuth discovery, token and revoke endpoints while the authorization server is running) with `Access-Control-Allow-Origin: *`, never `Access-Control-Allow-Credentials`, and a 204 preflight with `Access-Control-Max-Age: 600`. Every other path gets no CORS headers and no preflight answer: its `OPTIONS` stays a 404, carrying only the `Vary: Origin` the plugin adds whenever a delegator decides. The plugin is registered in a scope of its own beside the routes it serves, so its hook runs on nothing else but the catch-all `OPTIONS` route it adds. Pure apart from registering routes and hooks.
 *
 * @packageDocumentation
 */

import cors, { type FastifyCorsOptions } from '@fastify/cors';
import type { FastifyInstance, FastifyRequest } from 'fastify';

/** One path that answers CORS requests, and what it allows. */
export interface CorsPath {
  /** The path, matched exactly (any query). */
  path: string;
  /** The methods a preflight allows. */
  methods: readonly string[];
  /** The request headers a preflight allows (beyond the simple ones). */
  allowedHeaders: readonly string[];
  /** The response headers a page may read (beyond the simple ones). */
  exposedHeaders: readonly string[];
  /** When it answers CORS requests (default: always). */
  when?: () => boolean;
}

/** `/mcp`: always (spec §6.8). */
export const MCP_CORS: CorsPath = {
  path: '/mcp',
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Authorization',
    'Content-Type',
    'Mcp-Session-Id',
    'Mcp-Protocol-Version',
    'Last-Event-ID',
  ],
  exposedHeaders: [
    'WWW-Authenticate',
    'Mcp-Session-Id',
    'Mcp-Protocol-Version',
  ],
};

/** How long a browser may cache a preflight answer (seconds). */
const PREFLIGHT_MAX_AGE_SECONDS = 600;

/**
 * The CORS options of a request: its path's, or none.
 *
 * @param paths - The paths that answer CORS requests.
 * @param url - The request URL (path and query).
 * @returns The options; `origin: false` (no CORS) for any other path.
 */
export function corsOptionsFor(
  paths: readonly CorsPath[],
  url: string,
): FastifyCorsOptions {
  const pathname = url.split('?', 1)[0];
  const match = paths.find((p) => p.path === pathname);
  if (!match || match.when?.() === false) return { origin: false };
  return {
    origin: '*',
    credentials: false,
    methods: [...match.methods],
    allowedHeaders: [...match.allowedHeaders],
    exposedHeaders: [...match.exposedHeaders],
    maxAge: PREFLIGHT_MAX_AGE_SECONDS,
    optionsSuccessStatus: 204,
  };
}

/**
 * Register routes in a scope that answers CORS requests on `paths` only.
 *
 * @param app - The app (its root, where `/mcp` sits).
 * @param paths - The paths that answer CORS requests.
 * @param routes - Registers the routes on the scope.
 */
export async function registerWithCors(
  app: FastifyInstance,
  paths: readonly CorsPath[],
  routes: (scope: FastifyInstance) => void | Promise<void>,
): Promise<void> {
  await app.register(async (scope) => {
    await scope.register(cors, {
      delegator: (request: FastifyRequest, callback) => {
        callback(null, corsOptionsFor(paths, request.url));
      },
    });
    await routes(scope);
  });
}
