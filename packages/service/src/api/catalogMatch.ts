/**
 * Maps a request to the server catalog entry whose route Fastify matched (`request.routeOptions.url` and the method), plus the decoded `*` value. Never re-parses the raw URL: Fastify decodes it before routing, so `/%63onfig` reaches the `/config` route and must be checked as `/config`.
 *
 * @remarks
 * `HEAD` resolves to the `GET` entry (Fastify answers `HEAD` from `GET`
 * routes).
 *
 * @packageDocumentation
 */

import {
  SERVER_CATALOG,
  type ServerEntryName,
} from '@karmaniverous/jeeves-server-core';
import type { FastifyRequest } from 'fastify';

import {
  collapseEmptySegments,
  PLAIN_PATH_ENTRIES,
  requirePlainPath,
} from '../routes/api/contentRoute.js';
import { InvalidPath } from './errors.js';

/** A request matched to a catalog entry. */
export interface CatalogMatch {
  /** The entry. */
  name: ServerEntryName;
  /** The decoded `*` value, for wildcard entries. */
  wildcard?: string;
}

/** Catalog entries by "METHOD path" (the path as registered). */
const ENTRIES: ReadonlyMap<string, ServerEntryName> = new Map(
  SERVER_CATALOG.entries.map((entry) => [
    `${entry.method} ${entry.path}`,
    entry.name,
  ]),
);

/**
 * The catalog entry registered at a route.
 *
 * @param method - HTTP method.
 * @param routeUrl - The route's path pattern, as registered.
 * @returns The entry, or undefined for any other route.
 */
export function catalogEntryAt(
  method: string,
  routeUrl: string | undefined,
): ServerEntryName | undefined {
  if (routeUrl === undefined) return undefined;
  return ENTRIES.get(`${method === 'HEAD' ? 'GET' : method} ${routeUrl}`);
}

/**
 * The catalog entry the route Fastify matched for a request belongs to.
 *
 * @param request - The request (routed).
 * @returns The entry and its decoded `*` value.
 * @throws When the route is no catalog entry: callers sit inside the
 *   catalog scope, so an unknown route fails closed (a masked 500).
 */
export function matchCatalogRequest(request: FastifyRequest): CatalogMatch {
  const routeUrl = request.routeOptions.url;
  const name = catalogEntryAt(request.method, routeUrl);
  if (name === undefined)
    throw new Error(
      `Route outside the server catalog: ${request.method} ${String(routeUrl)}`,
    );
  if (!routeUrl?.endsWith('/*')) return { name };
  const params = request.params as { '*'?: string } | undefined;
  return { name, wildcard: params?.['*'] ?? '' };
}

/**
 * Read a wildcard route's `*` in its one form, for the access hook and the
 * handler alike, so both check and use the same path. Run once per
 * request, before anything reads the path:
 *
 * - one leading `/` is the browse path without it (T30, #351 finding 22):
 *   the server's own replies write paths so (`/d/…`), and a model copies
 *   them back, so `/api/file//d/x.md` means `/api/file/d/x.md`;
 * - on the file and folder operations ({@link PLAIN_PATH_ENTRIES}) a path
 *   not spelt plainly is refused ({@link requirePlainPath}); on every other
 *   entry each run of `/` is read as one ({@link collapseEmptySegments}),
 *   wherever it is, so `d//tmp/x` is `d/tmp/x` as `d/tmp//x` always was
 *   (T30b, #351 finding 34). Before T30b an empty segment right after the
 *   root failed the scope check (403) while one further in passed it.
 *
 * @param request - The request (routed).
 * @throws `SERVER_INVALID_PATH` (400) when the path still starts with `/`,
 *   or isn't spelt plainly on an operation: it can't be parsed, which is
 *   never a scope error.
 */
export function normalizeWildcard(request: FastifyRequest): void {
  const routeUrl = request.routeOptions.url;
  if (!routeUrl?.endsWith('/*')) return;
  const params = request.params as { '*'?: string } | undefined;
  const wildcard = params?.['*'];
  if (params === undefined || wildcard === undefined) return;
  const plain = wildcard.startsWith('/') ? wildcard.slice(1) : wildcard;
  if (plain.startsWith('/')) throw new InvalidPath('Invalid path');
  const name = catalogEntryAt(request.method, routeUrl);
  if (name !== undefined && PLAIN_PATH_ENTRIES.has(name))
    requirePlainPath(plain);
  params['*'] = collapseEmptySegments(plain);
}
