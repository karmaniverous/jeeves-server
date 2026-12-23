/**
 * The utility entries of the server catalog: the liveness probe, auth status and magic link, the machine-key exchange routes and search. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import {
  access,
  INSIDER_OR_BEARER,
  MACHINE_SEED,
  PUBLIC,
  route,
} from './route.js';
import {
  authStatusQuerySchema,
  authStatusResponseSchema,
  healthResponseSchema,
  insiderKeyResponseSchema,
  pathKeyResponseSchema,
  searchBodySchema,
  searchResponseSchema,
  sendMagicLinkBodySchema,
  sendMagicLinkResponseSchema,
} from './utilitySchemas.js';

/** The utility entries. */
export const UTILITY_ENTRIES = [
  {
    ...route('health', 'GET', '/health'),
    /** Only that the server is running: nothing behind it is checked. */
    response: healthResponseSchema,
    ...access(PUBLIC, 'read'),
  },
  {
    ...route('authStatus', 'GET', '/api/auth/status'),
    /** The share parameters, and the path to test them on. */
    query: authStatusQuerySchema,
    /**
     * Who the caller is. An unknown caller gets `authenticated: false`, not
     * 401.
     */
    response: authStatusResponseSchema,
    ...access(PUBLIC, 'read'),
  },
  {
    ...route('sendMagicLink', 'POST', '/api/auth/magic'),
    /** Who is signing in, and where they go afterwards. */
    body: sendMagicLinkBodySchema,
    /**
     * Where to enter the emailed code. It is the same for a stranger's address,
     * so it doesn't reveal who is an insider.
     */
    response: sendMagicLinkResponseSchema,
    ...access(PUBLIC, 'write'),
  },
  {
    ...route('pathKey', 'GET', '/key'),
    /** What the key should open. */
    query: z.object({
      /**
       * The path as it appears in the URL, `/<root>/<path>`. The key opens it,
       * and everything below it when it is a directory.
       */
      path: z.string().describe('Path to compute the outsider key for.'),
    }),
    /** The key to send as `k`. It doesn't expire. */
    response: pathKeyResponseSchema,
    ...access(MACHINE_SEED, 'read'),
  },
  {
    ...route('insiderKey', 'GET', '/insider-key'),
    /** The key to send as `k`. */
    response: insiderKeyResponseSchema,
    ...access(MACHINE_SEED, 'read'),
  },
  {
    ...route('search', 'POST', '/api/search'),
    /** What to look for, and any filter. */
    body: searchBodySchema,
    /** Matching files the caller's scopes allow, best first. */
    response: searchResponseSchema,
    ...access(INSIDER_OR_BEARER, 'read'),
  },
  {
    ...route('searchFacets', 'GET', '/api/search/facets'),
    /**
     * Whatever jeeves-watcher answers, passed on unchecked. It can be a minute
     * old, since the server caches it.
     */
    response: z.unknown(),
    ...access(INSIDER_OR_BEARER, 'read'),
  },
] as const;
