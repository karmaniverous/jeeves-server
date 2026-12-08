/**
 * The `authorizationServer` config block (spec 3.19 §7; Decisions 130, 133, 135) and its cross-field rule: off by default; when enabled, a `grantDir`, a `publicUrl` that is an origin with no path, and `auth.sessionSecret` are required. Each `clients.allow` entry must parse as an `https` URL with no query, fragment or user info (`parsePlainHttpsUrl`, the parser the allow-list matches with), and have a path: a bare origin is refused. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { parsePlainHttpsUrl } from './httpsUrl.js';
import type { JeevesConfigObject } from './schema.js';

/**
 * One `clients.allow` entry: a CIMD `client_id` URL, or a prefix of one
 * when its path ends with `/` (spec §7, "How a `clients.allow` entry
 * matches"). A bare origin (path `/`) is refused: as a prefix it would
 * admit every client document on the host, which on a shared host means
 * every user's.
 */
export const clientAllowEntrySchema = z.string().superRefine((entry, ctx) => {
  const url = parsePlainHttpsUrl(entry);
  if (!url)
    ctx.addIssue({
      code: 'custom',
      message:
        'Each clients.allow entry must be an https URL with no query, fragment or user info',
    });
  else if (url.pathname === '/')
    ctx.addIssue({
      code: 'custom',
      message:
        'A clients.allow entry needs a path: a client_id URL, or a prefix ending in / (https://host/path/). A bare origin would admit every client document on that host',
    });
});

/** A client registered in config (Decision 133). */
export const staticClientSchema = z.object({
  /** Its `client_id`. */
  clientId: z.string().min(1),
  /** The name consent and Connected apps show. */
  name: z.string().min(1),
  /** Its redirect URIs, matched exactly. */
  redirectUris: z.array(z.url()).min(1),
});

/** The authorization server (incoming OAuth), off unless `enabled`. */
export const authorizationServerSchema = z.object({
  /** Whether the authorization server runs (Decision 135). */
  enabled: z.boolean().default(false),
  /** Where grant files live; required when enabled. */
  grantDir: z.string().min(1).optional(),
  /** Lifetime of an access token (seconds). */
  accessTokenTtlSeconds: z.number().int().min(60).max(86400).default(3600),
  /** Days after its last refresh that a grant expires (Decision 130). */
  grantIdleDays: z.number().int().min(1).default(30),
  /** Which clients may connect (Decision 133). */
  clients: z
    .object({
      /** Whether the release's `KNOWN_CLIENTS` are admitted (Decision 158). */
      known: z.boolean().default(true),
      /** CIMD `client_id` URLs, or prefixes of them (ending in `/`), added to `KNOWN_CLIENTS`. */
      allow: z.array(clientAllowEntrySchema).default([]),
      /** Clients registered here, with exact redirect URIs. */
      static: z.array(staticClientSchema).default([]),
    })
    .prefault({}),
});

/**
 * Whether a URL is an origin alone: no path beyond `/`, no query, fragment
 * or user info.
 *
 * @param value - A URL the schema already parsed.
 * @returns Whether it is.
 */
const isOrigin = (value: string): boolean => {
  const url = new URL(value);
  return (
    url.pathname === '/' &&
    !url.search &&
    !url.hash &&
    !url.username &&
    !url.password &&
    !/[?#]/.test(value)
  );
};

/**
 * Decision 135: enabling the authorization server requires a `grantDir`,
 * `publicUrl` as an origin with no path, and `auth.sessionSecret`.
 *
 * @param config - The parsed config.
 * @param ctx - The refinement context.
 */
export function refineAuthorizationServer(
  config: JeevesConfigObject,
  ctx: z.RefinementCtx,
): void {
  if (!config.authorizationServer?.enabled) return;
  const required = (path: (string | number)[], message: string) => {
    ctx.addIssue({ code: 'custom', message, path });
  };
  if (!config.authorizationServer.grantDir)
    required(
      ['authorizationServer', 'grantDir'],
      'authorizationServer.grantDir is required when the authorization server is enabled',
    );
  if (!config.publicUrl)
    required(
      ['publicUrl'],
      'publicUrl is required when the authorization server is enabled',
    );
  else if (!isOrigin(config.publicUrl))
    required(
      ['publicUrl'],
      'publicUrl must be an origin with no path (https://host[:port]) when the authorization server is enabled',
    );
  if (!config.auth.sessionSecret)
    required(
      ['auth', 'sessionSecret'],
      'auth.sessionSecret is required when the authorization server is enabled',
    );
}
