/**
 * `registerOAuthMetadataRoutes`: serve the authorization-server and protected-resource metadata documents on their well-known paths, without auth and with `Cache-Control` set.
 *
 * Registers Fastify routes. Each document is checked against its schema when
 * the routes are registered, so a bad document fails startup rather than a
 * client. The path of each comes from `wellKnownUrl` (the issuer's for the
 * authorization server, each resource's own for protected-resource metadata).
 * Which documents exist, and what they say, are the caller's decisions.
 *
 * @packageDocumentation
 */

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import {
  authorizationServerMetadataSchema,
  protectedResourceMetadataSchema,
} from './schemas.js';
import { wellKnownUrl } from './wellKnown.js';

/** The documents to serve, and how long clients may cache them. */
export const oauthMetadataRoutesOptionsSchema = z.strictObject({
  /** RFC 8414 metadata, served for its `issuer`. */
  authorizationServer: authorizationServerMetadataSchema.optional(),
  /** RFC 9728 metadata, one per resource, served for its `resource`. */
  resources: z.array(protectedResourceMetadataSchema).default([]),
  /** `Cache-Control: public, max-age=<seconds>` (spec §6.1: 300). */
  maxAgeSeconds: z.number().int().nonnegative().default(300),
});

/** The documents to serve. */
export type OAuthMetadataRoutesOptions = z.input<
  typeof oauthMetadataRoutesOptionsSchema
>;

/**
 * Register the metadata routes.
 *
 * @param app - The Fastify instance (or plugin scope).
 * @param options - The documents.
 * @returns The paths registered.
 * @throws ZodError when a document doesn't match its schema; Error when two
 *   documents share a path.
 */
export function registerOAuthMetadataRoutes(
  app: FastifyInstance,
  options: OAuthMetadataRoutesOptions,
): string[] {
  const { authorizationServer, resources, maxAgeSeconds } =
    oauthMetadataRoutesOptionsSchema.parse(options);
  const documents: [string, object][] = [
    ...(authorizationServer
      ? [
          [
            wellKnownUrl(
              authorizationServer.issuer,
              'oauth-authorization-server',
            ),
            authorizationServer,
          ] as [string, object],
        ]
      : []),
    ...resources.map(
      (doc) =>
        [wellKnownUrl(doc.resource, 'oauth-protected-resource'), doc] as [
          string,
          object,
        ],
    ),
  ];
  const paths = documents.map(([url]) => new URL(url).pathname);
  if (new Set(paths).size !== paths.length)
    throw new Error('two OAuth metadata documents share a path');
  documents.forEach(([, document], index) => {
    app.get(paths[index], async (_request, reply) =>
      reply
        .header('cache-control', `public, max-age=${String(maxAgeSeconds)}`)
        .type('application/json; charset=utf-8')
        .send(document),
    );
  });
  return paths;
}
