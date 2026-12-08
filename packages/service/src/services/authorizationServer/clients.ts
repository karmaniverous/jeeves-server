/**
 * Client policy (spec 3.19 §7, Decision 133): which clients may connect, and what each registered. A static client (`clients.static`) is matched by its exact `client_id`; any other `client_id` must match `clients.allow` before its Client ID Metadata Document is fetched (through the protocol module's `fetchClientMetadata`, which checks the allow-list again before any request). A refusal names the `grant_refused` reason it logs: `notAllowed` for an unlisted client, `metadata` for a document that can't be fetched or parsed. Network I/O through the CIMD fetch.
 *
 * @packageDocumentation
 */

import {
  fetchClientMetadata,
  type FetchClientMetadataOptions,
  matchesAllowList,
} from './protocol/index.js';
import type { AuthorizationServerSettings } from './settings.js';

/** A client allowed to connect. */
export interface Client {
  /** Its `client_id`. */
  clientId: string;
  /** Its name, for the consent page and the grant. */
  name: string;
  /** The redirect URIs it registered. */
  redirectUris: readonly string[];
}

/** Why a client was refused (`grant_refused`'s reason). */
export type ClientRefusal = 'notAllowed' | 'metadata';

/** The result of {@link resolveClient}. */
export type ClientResult =
  { ok: true; client: Client } | { ok: false; reason: ClientRefusal };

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
      name: found.name,
      redirectUris: found.redirectUris,
    }
  );
}

/**
 * Whether a `client_id` may still connect, without fetching anything: a
 * static client, or one `clients.allow` admits. The token endpoint asks
 * this of every request (spec §6.5, `invalid_client`).
 *
 * @param settings - The authorization server's settings.
 * @param clientId - The `client_id`.
 * @returns Whether it may.
 */
export function isClientAllowed(
  settings: AuthorizationServerSettings,
  clientId: string,
): boolean {
  return (
    staticClient(settings, clientId) !== undefined ||
    matchesAllowList(clientId, settings.clients.allow)
  );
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
  const known = staticClient(settings, clientId);
  if (known) return { ok: true, client: known };
  if (!matchesAllowList(clientId, settings.clients.allow))
    return { ok: false, reason: 'notAllowed' };
  const result = await fetchClientMetadata(clientId, {
    ...options,
    allow: settings.clients.allow,
  });
  if (!result.ok) return { ok: false, reason: 'metadata' };
  const { metadata } = result;
  return {
    ok: true,
    client: {
      clientId,
      name: metadata.client_name ?? new URL(clientId).host,
      redirectUris: metadata.redirect_uris,
    },
  };
}
