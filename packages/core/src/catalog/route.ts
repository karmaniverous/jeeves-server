/**
 * Shared parts of the jeeves-server catalog entries: the `route` helper (name, method, path, description), the auth specs of the access classes, the `*` path params and the share-credential query (`shareQuerySchema`). Pure.
 *
 * @remarks
 * Auth specs are descriptive (jeeves spec Decision 80): the service's access
 * hook enforces the access model. Identity and share credentials travel as
 * the `k` query parameter or the `jeeves_session` cookie; an insider's MCP
 * key travels as `Authorization: Bearer`, declared only on the entries that
 * accept it (Decision 48); the key-exchange routes take the raw machine seed
 * in `X-API-Key`.
 *
 * @packageDocumentation
 */

import type { AuthSpec, EntryKind } from '@karmaniverous/jeeves/catalog';
import { z } from 'zod';

import { ENTRY_DESCRIPTIONS } from './descriptions.js';

/** The server's own entry names (other than the three standard ones). */
export type ServerRouteName = keyof typeof ENTRY_DESCRIPTIONS;

/**
 * Name, method, path and description of a server entry.
 *
 * @param name - Entry name (also the SDK method, the OpenAPI `operationId`
 *   and the base of the name of any tool built from the catalog).
 * @param method - HTTP method.
 * @param path - Route path (Fastify syntax).
 * @returns The entry's identity fields.
 */
export function route<
  const N extends ServerRouteName,
  const M extends 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT',
  const P extends string,
>(name: N, method: M, path: P) {
  return {
    /**
     * Unique entry name: the SDK method, the OpenAPI `operationId` and, in
     * snake_case after a client's prefix, the tool's name.
     */
    name,
    /** HTTP method. */
    method,
    /**
     * Route path in Fastify syntax: `:name` is one segment, `*` the rest of the
     * path.
     */
    path,
    /**
     * What the entry does, from `ENTRY_DESCRIPTIONS`: the OpenAPI description
     * and, unless a client overrides it, the tool's.
     */
    description: ENTRY_DESCRIPTIONS[name],
  } as const;
}

/**
 * Who may call a server entry, and what calling it does.
 *
 * @param auth - One of the auth specs below.
 * @param kind - Its effect on what the server holds.
 * @returns The entry's access fields.
 */
export function access<const A extends AuthSpec, const K extends EntryKind>(
  auth: A,
  kind: K,
) {
  return {
    /**
     * The credentials the entry accepts. Descriptive: clients, OpenAPI and
     * tools read it, and the service's access hook is what enforces access.
     */
    auth,
    /**
     * `read` changes nothing a caller can see; `write` creates or changes
     * something; `destructive` can lose data or cut off access. Tools take
     * their read-only and destructive hints from it.
     */
    kind,
  } as const;
}

/** The URL key (`k`): an insider, machine or share key. */
const URL_KEY = {
  /** Sent in the query string, so it works in a link. */
  in: 'query',
  /** The parameter a key travels in. */
  name: 'k',
} as const;

/** The browser session cookie. */
const SESSION_COOKIE = {
  /** Sent by the browser itself, never by a client's code. */
  in: 'cookie',
  /** The cookie sign-in sets. */
  name: 'jeeves_session',
} as const;

/** An insider's MCP key, `Authorization: Bearer <key>` (Decision 33). */
const BEARER = {
  /** Sent in the `Authorization` header. */
  in: 'bearer',
} as const;

/**
 * An insider's MCP key in a header of its own, which a cloud environment can
 * add by itself (Decisions 174, 231).
 */
const EVENT_KEY_HEADER = {
  /** Sent in a header, so the MCP key stays out of URLs and their logs. */
  in: 'header',
  /**
   * The header the MCP key travels in. `/event` and the downloads read it,
   * and `/event` doesn't accept a key in `Authorization`.
   */
  name: 'X-Jeeves-Event-Key',
} as const;

/**
 * A transcript pass in a header of its own (server spec 3.23, Design 16): it
 * files one session's transcript and opens nothing else.
 */
const TRANSCRIPT_PASS_HEADER = {
  /** Sent in a header, so the pass stays out of URLs and their logs. */
  in: 'header',
  /** Goes before an `X-Jeeves-Event-Key` on the same request. */
  name: 'X-Jeeves-Transcript-Pass',
} as const;

/** What every identity-only auth spec carries. */
const IDENTITY_ONLY = {
  /** A share credential is refused, even for a path it opens. */
  insiderOnly: true,
} as const;

/**
 * `insider`, `admin` and `content + insider` entries: an identity only
 * (the service narrows `admin` to identities with no scopes).
 */
export const INSIDER_ONLY = {
  /** An insider or machine key in the URL, or a browser session. */
  schemes: [URL_KEY, SESSION_COOKIE],
  ...IDENTITY_ONLY,
} as const satisfies AuthSpec;

/**
 * `navigation` and `content` entries: an identity (session, insider key, or
 * an MCP key or access token as a bearer) or a share credential.
 */
export const KEY_SESSION_OR_BEARER = {
  /**
   * An insider, machine or share key in the URL, a browser session, or an MCP
   * key or access token.
   */
  schemes: [URL_KEY, SESSION_COOKIE, BEARER],
} as const satisfies AuthSpec;

/**
 * The downloads (raw files and exports): {@link KEY_SESSION_OR_BEARER}, and
 * an insider's MCP key in `X-Jeeves-Event-Key`, read when the request has no
 * other credential (Decision 231).
 */
export const DOWNLOADER = {
  /**
   * An insider, machine or share key in the URL, a browser session, an MCP
   * key or access token, or an MCP key in its own header.
   */
  schemes: [URL_KEY, SESSION_COOKIE, BEARER, EVENT_KEY_HEADER],
} as const satisfies AuthSpec;

/**
 * Identity-only entries that also accept an MCP key (`mcpKey`, Decision
 * 48): {@link INSIDER_ONLY} plus the bearer scheme.
 */
export const INSIDER_OR_BEARER = {
  /**
   * An insider or machine key in the URL, a browser session, or an MCP key or
   * access token.
   */
  schemes: [URL_KEY, SESSION_COOKIE, BEARER],
  ...IDENTITY_ONLY,
} as const satisfies AuthSpec;

/**
 * `bearerOnly` entries (an `insider` class in the `mcp` resource): an
 * insider's MCP key or a grant's access token only, through the MCP
 * endpoint; the service refuses every other identity.
 */
export const BEARER_ONLY = {
  /** An MCP key or a grant's access token, and nothing else. */
  schemes: [BEARER],
  ...IDENTITY_ONLY,
} as const satisfies AuthSpec;

/**
 * `sessionOnly` entries (an `insider` class): a browser session only; the
 * service refuses every other identity (next-api.md, Access model changes).
 */
export const SESSION_ONLY = {
  /** A browser session, and nothing else: a leaked key can't call these. */
  schemes: [SESSION_COOKIE],
  ...IDENTITY_ONLY,
} as const satisfies AuthSpec;

/** `machineSeed` entries: the raw machine seed in `X-API-Key`. */
export const MACHINE_SEED = {
  /** The machine key's seed itself, not a key derived from it. */
  schemes: [
    {
      /** Sent in a header, so the seed stays out of URLs and their logs. */
      in: 'header',
      /** The header the seed travels in. */
      name: 'X-API-Key',
    },
  ],
} as const satisfies AuthSpec;

/**
 * `eventKey` entries: a key valid for `/event`, as `k` (with `exp` when it
 * expires), signed by a machine key or an unscoped insider (Decision 74);
 * or an insider's MCP key in `X-Jeeves-Event-Key`, which names the insider and
 * reaches only insider routes (Decisions 171, 174); or a transcript pass in
 * `X-Jeeves-Transcript-Pass`.
 */
export const EVENT_KEY = {
  /**
   * An event key in the URL for webhooks, an insider's MCP key in its own
   * header, or a transcript pass in another.
   */
  schemes: [URL_KEY, EVENT_KEY_HEADER, TRANSCRIPT_PASS_HEADER],
} as const satisfies AuthSpec;

/** `public` entries. */
export const PUBLIC = 'none' as const satisfies AuthSpec;

/**
 * Share-link parameters other than `k`, accepted by every content and
 * navigation entry (and read by `authStatus`): an expiry, the deep-share
 * fields and the legacy key parameter. All optional strings.
 */
export const shareQuerySchema = z.object({
  /** Expiry (Unix ms) of an expiring share key. */
  exp: z
    .string()
    .optional()
    .describe('Share link expiry (Unix milliseconds), for expiring keys.'),
  /** Deep share depth. */
  d: z.string().optional().describe('Deep share depth.'),
  /** Deep share: `1` when directories may be listed. */
  dirs: z
    .string()
    .optional()
    .describe('Deep share: 1 when directories below the shared path open.'),
  /** Deep share stack (compressed). */
  s: z.string().optional().describe('Deep share path stack.'),
  /** Legacy name of `k`. */
  key: z.string().optional().describe('Legacy name of the k parameter.'),
});

/**
 * The `*` path parameter: a browse path (`<root>/<path>`).
 *
 * @param description - What the path addresses.
 * @returns The params schema.
 */
export const wildcardParams = (description: string) =>
  z.object({
    /**
     * The rest of the URL path after the route's prefix: a browse path
     * (`<root>/<path>`), without a leading slash.
     */
    '*': z.string().describe(description),
  });

/** `*` of the content entries that address a file or a directory. */
export const browsePathParams = wildcardParams(
  'Browse path (e.g. "<drive>/path/to/file.md")',
);

/** The path field of the entries that address a file or a directory. */
export const BROWSE_PATH = {
  /**
   * The browse path in the URL. The access hook checks it against the caller's
   * scopes before the handler runs.
   */
  params: browsePathParams,
} as const;

/** The query field of the entries that take no query of their own. */
export const SHARE_QUERY = {
  /**
   * The share-link parameters that go with `k`. A caller with any other
   * credential leaves them out.
   */
  query: shareQuerySchema,
} as const;
