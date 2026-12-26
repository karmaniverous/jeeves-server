/**
 * Client credentials (`ServerAuth`) and how each reaches a request: a key (`k`) or an MCP key (`Authorization: Bearer`) through jeeves' catalog client, on the entries that list that scheme; a share credential or a browser session through a wrapper around `fetch`. Pure apart from wrapping `fetch`.
 *
 * @packageDocumentation
 */

import type { ClientAuth } from '@karmaniverous/jeeves/catalog';

import { appendQuery } from './query.js';
import { invalidOptions } from './ServerError.js';

/**
 * A share-link credential: the parameters of a `/browse` share URL. `k` is
 * the outsider key; `exp` marks an expiring key; `d`, `dirs` and `s` are a
 * deep share's depth, directory flag and path stack.
 */
export interface ShareCredential {
  /** Outsider key. */
  k: string;
  /** Expiry (Unix ms) of an expiring key. */
  exp?: string;
  /** Deep share depth. */
  d?: string;
  /** Deep share: `1` when directories below the shared path open. */
  dirs?: string;
  /** Deep share path stack. */
  s?: string;
}

/**
 * How the client authenticates.
 *
 * - `{ key }`: an insider or machine key, sent as `k` to every entry whose
 *   `auth` lists it (not to public entries). Derive it yourself, e.g. with
 *   `computeInsiderKey(seed)` from `@karmaniverous/jeeves-server-core`; the
 *   SDK takes no seeds, so it stays browser-safe.
 * - `{ bearer }`: an insider's MCP key, sent as `Authorization: Bearer` to
 *   every entry whose `auth` declares the bearer scheme (the entries that
 *   accept an MCP key: the MCP tools' entries, the uploads and the
 *   downloads, exports included); other entries, public ones included, get
 *   no credential (Decision 48). Only an MCP key: the server refuses any
 *   other bearer token with 401.
 * - `{ share }`: a share-link credential, added to every request's query.
 * - `{ session: true }`: a browser's session cookie, sent with
 *   `credentials: 'same-origin'`.
 */
export type ServerAuth =
  | {
      /** An insider or machine key, already derived: never the seed. */
      key: string;
    }
  | {
      /** An MCP key as the Connect page shows it, without `Bearer`. */
      bearer: string;
    }
  | {
      /**
       * The parameters copied from a share URL's query, unchanged: the server
       * signed them together.
       */
      share: ShareCredential;
    }
  | {
      /**
       * Always true: the browser holds the cookie, so there is nothing to pass.
       */
      session: true;
    };

/** The share parameters, in the order a share URL carries them. */
const SHARE_PARAMS = ['k', 'exp', 'd', 'dirs', 's'] as const;

/**
 * A share credential's parameters as `[name, value]` pairs (absent fields
 * omitted).
 *
 * @param share - The credential.
 * @returns The pairs.
 */
export function shareParams(share: ShareCredential): [string, string][] {
  return SHARE_PARAMS.flatMap((name) => {
    const value = share[name];
    return value === undefined ? [] : [[name, value] as [string, string]];
  });
}

/**
 * Check a credential.
 *
 * @param auth - The credential.
 * @returns It.
 * @throws {@link ServerError} `invalid_options` for an empty key, MCP key
 *   or share key, or an object of none of the four kinds.
 */
export function checkAuth(auth: ServerAuth): ServerAuth {
  if ('key' in auth) {
    if (typeof auth.key !== 'string' || auth.key === '')
      throw invalidOptions('auth.key must be a non-empty string');
    return auth;
  }
  if ('bearer' in auth) {
    if (typeof auth.bearer !== 'string' || auth.bearer === '')
      throw invalidOptions('auth.bearer must be a non-empty string');
    return auth;
  }
  if ('share' in auth) {
    if (typeof auth.share.k !== 'string' || auth.share.k === '')
      throw invalidOptions('auth.share.k must be a non-empty string');
    return auth;
  }
  if ((auth as { session?: unknown }).session !== true)
    throw invalidOptions(
      'auth must be { key }, { bearer }, { share } or { session: true }',
    );
  return auth;
}

/**
 * The credential jeeves' catalog client attaches itself.
 *
 * @param auth - The client's credential.
 * @returns `k` as a query credential for a key, the bearer credential for
 *   an MCP key, else nothing.
 */
export function catalogAuth(
  auth: ServerAuth | undefined,
): ClientAuth | undefined {
  if (auth === undefined) return undefined;
  if ('key' in auth) return { query: { name: 'k', value: auth.key } };
  if ('bearer' in auth) return { bearer: auth.bearer };
  return undefined;
}

/** A `fetch`-compatible function (the global `fetch` by default). */
export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

/**
 * Adapt a {@link FetchLike} to the `fetch` signature jeeves' catalog client
 * takes, applying a share or session credential: a share credential's
 * parameters are added to every request URL (parameters already present
 * stay as they are); a session sets `credentials: 'same-origin'`.
 *
 * @param fetchImpl - The caller's fetch.
 * @param auth - The client's credential.
 * @returns A `typeof fetch` calling `fetchImpl`.
 */
export function withAuth(
  fetchImpl: FetchLike,
  auth: ServerAuth | undefined,
): typeof fetch {
  const share =
    auth !== undefined && 'share' in auth ? shareParams(auth.share) : [];
  const session = auth !== undefined && 'session' in auth;
  return (input, init) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    return fetchImpl(appendQuery(url, share), {
      ...init,
      ...(session ? { credentials: 'same-origin' } : {}),
    });
  };
}
