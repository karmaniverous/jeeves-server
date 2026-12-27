/**
 * Location, `info` block and options of jeeves-server-core's committed OpenAPI document (`openapi.json`), shared by the writer (`write-openapi.ts`) and the drift test: the `oauth2` scheme of the authorization server (spec 3.19 §8.1, Decision 148). Reads `package.json`; no writes.
 *
 * @packageDocumentation
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type {
  OpenApiInfo,
  OpenApiOptions,
} from '@karmaniverous/jeeves/openapi';

import {
  type Permission,
  PERMISSION_WORDS,
  PERMISSIONS,
} from '../src/catalog/grantSchemas.js';
import { permissionOf } from '../src/catalog/permissionOf.js';
import type { ServerEntryName } from '../src/catalog/serverCatalog.js';

/** The committed document. */
export const OPENAPI_FILE = fileURLToPath(
  new URL('../openapi.json', import.meta.url),
);

/**
 * The document's `info`: title, jeeves-server-core's current version,
 * description.
 *
 * @returns OpenAPI `info`.
 */
export function openApiInfo(): OpenApiInfo {
  const pkg = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
  ) as { version: string };
  return {
    title: 'jeeves-server',
    version: pkg.version,
    description:
      'Machine API of the jeeves-server service: the routes in its endpoint catalog (SERVER_CATALOG). Credentials: an insider, machine or share key as the k query parameter, or the jeeves_session cookie; the key-exchange routes take the raw machine seed in X-API-Key. Operations marked x-jeeves-insider-only refuse share credentials.',
  };
}

/** Each permission as an OAuth scope: the level and what it adds. */
const SCOPES = Object.fromEntries(
  PERMISSIONS.map((p: Permission, i) => [
    p,
    i === 0
      ? `${PERMISSION_WORDS[p]}.`
      : `${PERMISSION_WORDS[p]}; includes ${PERMISSIONS.slice(0, i).join(' and ')}.`,
  ]),
);

/**
 * The document's options: the authorization server's `oauth2` scheme
 * (Decision 148), its URLs relative to the server, its scopes the three
 * permission levels, and each bearer entry offered the level it
 * needs (`permissionOf`, Decision 128).
 *
 * @returns OpenAPI options.
 */
export function openApiOptions(): OpenApiOptions {
  return {
    oauth2: {
      description:
        "OAuth 2.1 authorization code with PKCE (S256), for public clients identified by a Client ID Metadata Document. Works only where the instance's authorization server is enabled (authorizationServer.enabled); elsewhere its endpoints answer 404. The access token is sent as Authorization: Bearer on the entries that accept a bearer credential. The scopes are levels: write includes read, and destructive includes both.",
      authorizationUrl: '/oauth2/authorize',
      tokenUrl: '/oauth2/token',
      scopes: SCOPES,
      scopesOf: ({ kind, name }) => [
        permissionOf({ kind, name: name as ServerEntryName }),
      ],
    },
  };
}
