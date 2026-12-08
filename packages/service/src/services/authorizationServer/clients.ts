/**
 * Client policy (spec 3.19 §7; Decisions 133, 158): which clients may connect, what admitted each, and what each registered. A static client (`clients.static`) is matched by its exact `client_id`; any other `client_id` must be in the allowed set, `clients.allow` plus the release's `KNOWN_CLIENTS` unless `clients.known` is `false`, before its Client ID Metadata Document is fetched (through the protocol module's `fetchClientMetadata`, which checks the same set again before any request). A client's source is the first of `static`, `config` and `known` that admits it (spec §6.7). A refusal names the `grant_refused` reason it logs: `notAllowed` for an unlisted client, `metadata` for a document that can't be fetched or parsed, with the fetch's refusal code and HTTP status for the service log (Decision 165). Network I/O through the CIMD fetch.
 *
 * @packageDocumentation
 */

import { KNOWN_CLIENTS } from '@karmaniverous/jeeves-server-core';

import {
  type ClientMetadataRefusal,
  fetchClientMetadata,
  type FetchClientMetadataOptions,
  matchesAllowList,
} from './protocol/index.js';
import type { AuthorizationServerSettings } from './settings.js';

/** What admitted a client (spec §6.7): `clients.static`, `clients.allow` or `KNOWN_CLIENTS`. */
export type ClientSource = 'static' | 'config' | 'known';

/** A client allowed to connect. */
export interface Client {
  /** Its `client_id`. */
  clientId: string;
  /** What admitted it. */
  source: ClientSource;
  /** Its name, for the consent page and the grant. */
  name: string;
  /** The host of its `client_id` URL (Decision 163); none for a static client. */
  host?: string;
  /** The redirect URIs it registered. */
  redirectUris: readonly string[];
}

/** Why a client was refused (`grant_refused`'s reason). */
export type ClientRefusal = 'notAllowed' | 'metadata';

/**
 * Why a client's metadata document was refused, for the service log
 * (Decision 165): the CIMD fetch's closed refusal code and, for `redirect` and
 * `http_status`, the HTTP status. Never the fetch's message, which may carry
 * what the remote host sent.
 */
export interface MetadataFailure {
  /** The CIMD fetch's refusal code. */
  reason: ClientMetadataRefusal;
  /** The HTTP status, for `redirect` and `http_status`. */
  status?: number;
}

/** The result of {@link resolveClient}. */
export type ClientResult =
  | { ok: true; client: Client }
  | { ok: false; reason: Exclude<ClientRefusal, 'metadata'> }
  | { ok: false; reason: 'metadata'; failure: MetadataFailure };

/** The CIMD fetch's collaborators (tests). */
export type ClientFetchOptions = Pick<
  FetchClientMetadataOptions,
  'fetch' | 'cache' | 'now'
>;

/**
 * The static client of a `client_id`, if one is configured.
 *
 * @param settings - The authorization server's settings.
 * @param clientId - The `client_id`.
 * @returns The client, or undefined.
 */
function staticClient(
  settings: AuthorizationServerSettings,
  clientId: string,
): Client | undefined {
  const found = settings.clients.static.find((c) => c.clientId === clientId);
  return (
    found && {
      clientId,
      source: 'static',
      name: found.name,
      redirectUris: found.redirectUris,
    }
  );
}

/** The `client_id`s of the release's known clients. */
const KNOWN_CLIENT_IDS: readonly string[] = KNOWN_CLIENTS.map(
  (c) => c.clientId,
);

/**
 * The allowed set of CIMD clients: `clients.allow`, plus `KNOWN_CLIENTS`
 * unless `clients.known` is `false` (Decision 158).
 *
 * @param settings - The authorization server's settings.
 * @returns The allow-list entries.
 */
export function allowedClientEntries(
  settings: AuthorizationServerSettings,
): readonly string[] {
  return settings.clients.known
    ? [...settings.clients.allow, ...KNOWN_CLIENT_IDS]
    : settings.clients.allow;
}

/**
 * What admits a `client_id`, without fetching anything: the first of
 * `static`, `config` and `known` (spec §6.7).
 *
 * @param settings - The authorization server's settings.
 * @param clientId - The `client_id`.
 * @returns The source, or undefined when nothing admits it.
 */
export function clientSourceOf(
  settings: AuthorizationServerSettings,
  clientId: string,
): ClientSource | undefined {
  if (staticClient(settings, clientId)) return 'static';
  if (matchesAllowList(clientId, settings.clients.allow)) return 'config';
  if (settings.clients.known && matchesAllowList(clientId, KNOWN_CLIENT_IDS))
    return 'known';
  return undefined;
}

/**
 * Whether a `client_id` may still connect, without fetching anything. The
 * token endpoint asks this of every request (spec §6.5, `invalid_client`),
 * so a client taken out of the allowed set is refused at its next refresh.
 *
 * @param settings - The authorization server's settings.
 * @param clientId - The `client_id`.
 * @returns Whether it may.
 */
export function isClientAllowed(
  settings: AuthorizationServerSettings,
  clientId: string,
): boolean {
  return clientSourceOf(settings, clientId) !== undefined;
}

/**
 * The client a `client_id` names: a static client, else an allowed one
 * whose metadata document is fetched and checked.
 *
 * @param settings - The authorization server's settings.
 * @param clientId - The `client_id`.
 * @param options - The fetch's collaborators (tests).
 * @returns The client, or why it was refused.
 */
export async function resolveClient(
  settings: AuthorizationServerSettings,
  clientId: string,
  options: ClientFetchOptions = {},
): Promise<ClientResult> {
  const configured = staticClient(settings, clientId);
  if (configured) return { ok: true, client: configured };
  // A static client returned above, so the source here is config or known.
  const source = clientSourceOf(settings, clientId);
  if (!source) return { ok: false, reason: 'notAllowed' };
  const result = await fetchClientMetadata(clientId, {
    ...options,
    allow: allowedClientEntries(settings),
  });
  if (!result.ok) {
    const { reason, status } = result;
    return {
      ok: false,
      reason: 'metadata',
      failure: status === undefined ? { reason } : { reason, status },
    };
  }
  const { metadata } = result;
  const { host } = new URL(clientId);
  return {
    ok: true,
    client: {
      clientId,
      source,
      name: metadata.client_name ?? host,
      host,
      redirectUris: metadata.redirect_uris,
    },
  };
}
