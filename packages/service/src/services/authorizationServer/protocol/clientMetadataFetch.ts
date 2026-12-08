/**
 * `fetchClientMetadata`: fetch and check a client's Client ID Metadata Document (CIMD), after checking its `client_id` against the allow-list and before trusting a byte of it.
 *
 * Network I/O through `httpsFetch` (or an injected fetch). Order: the
 * `client_id` must be a canonical `https` URL with a path and be on
 * the allow-list (the service's allowed set: `clients.allow` plus the known
 * clients, spec §7) before any request is made; then the cache; then
 * one GET with no redirects followed, a time limit and a size limit; the body
 * must parse against `clientMetadataSchema` and name the URL fetched as its
 * `client_id`. Every failure is a typed refusal, never a throw.
 *
 * @packageDocumentation
 */

import { parsePlainHttpsUrl } from '@karmaniverous/jeeves-server-core';
import { z } from 'zod';

import { matchesAllowList } from './allowList.js';
import { discardBody, readBoundedBody } from './boundedBody.js';
import {
  type ClientMetadataCache,
  createClientMetadataCache,
} from './clientMetadataCache.js';
import {
  AddressRefusedError,
  type FetchLike,
  httpsFetch,
} from './httpsFetch.js';
import { isRefusedIpLiteral } from './publicAddress.js';
import { type ClientMetadata, clientMetadataSchema } from './schemas.js';

/** Why a client's metadata was refused. */
export const clientMetadataRefusalSchema = z.enum([
  /** The `client_id` is not a canonical `https` URL with a path. */
  'invalid_client_id',
  /** The `client_id` is not on the allow-list (nothing was fetched). */
  'not_allowed',
  /** The host is, or resolves to, a non-public address. */
  'address_refused',
  /** The server answered with a redirect, which is never followed. */
  'redirect',
  /** The server answered with a status other than 200. */
  'http_status',
  /** The body is larger than `maxBytes`. */
  'too_large',
  /** No complete answer within `timeoutMs`. */
  'timeout',
  /** The request failed (DNS, TLS, connection). */
  'network',
  /** The body is not JSON, or not a client metadata document. */
  'invalid_metadata',
  /** The document's `client_id` is not the URL it was fetched from. */
  'client_id_mismatch',
]);

/** Why a client's metadata was refused. */
export type ClientMetadataRefusal = z.infer<typeof clientMetadataRefusalSchema>;

/**
 * The result of {@link fetchClientMetadata}. A refusal's `status` is the HTTP
 * status the server answered, given for `redirect` and `http_status` only.
 */
export type ClientMetadataResult =
  | { ok: true; metadata: ClientMetadata }
  | {
      ok: false;
      reason: ClientMetadataRefusal;
      message: string;
      status?: number;
    };

/** The limits and collaborators of {@link fetchClientMetadata}. */
export const fetchClientMetadataOptionsSchema = z.strictObject({
  /** The allow-list: `client_id` URLs and prefixes (spec §7), the service's allowed set. */
  allow: z.array(z.string()).readonly(),
  /** The time limit for the whole fetch, body included. */
  timeoutMs: z.number().int().positive().default(5000),
  /** The largest body accepted. */
  maxBytes: z
    .number()
    .int()
    .positive()
    .default(5 * 1024),
  /** The transport (default: `httpsFetch`). */
  fetch: z.custom<FetchLike>((v) => typeof v === 'function').optional(),
  /** The cache (default: one shared by every call that passes none). */
  cache: z
    .custom<ClientMetadataCache>(
      (v) => typeof v === 'object' && v !== null && 'get' in v && 'set' in v,
    )
    .optional(),
  /** The clock, in ms (default: `Date.now`). */
  now: z.custom<() => number>((v) => typeof v === 'function').optional(),
});

/** The limits and collaborators of {@link fetchClientMetadata}. */
export type FetchClientMetadataOptions = z.input<
  typeof fetchClientMetadataOptionsSchema
>;

const sharedCache = createClientMetadataCache();

/** Shorthand for a refusal. */
const refuse = (
  reason: ClientMetadataRefusal,
  message: string,
): ClientMetadataResult => ({ ok: false, reason, message });

/**
 * A refusal of the server's answer, naming its HTTP status.
 *
 * @param reason - `redirect` or `http_status`.
 * @param status - The status the server answered.
 * @returns The refusal.
 */
const refuseStatus = (
  reason: 'redirect' | 'http_status',
  status: number,
): ClientMetadataResult => ({
  ok: false,
  reason,
  message:
    reason === 'redirect'
      ? `redirect (${String(status)})`
      : `status ${String(status)}`,
  status,
});

/**
 * Whether a `client_id` is a CIMD URL: `https`, a path other than `/`, no
 * query, fragment or user info, and already in canonical form (so the URL
 * fetched is exactly the `client_id`, with no dot segments).
 *
 * @param clientId - The `client_id`.
 * @returns Whether it may be fetched.
 */
function isCimdUrl(clientId: string): boolean {
  const url = parsePlainHttpsUrl(clientId);
  return url !== undefined && url.href === clientId && url.pathname !== '/';
}

/**
 * Map a failed request to a refusal.
 *
 * @param error - What the transport threw.
 * @param signal - The request's time-limit signal.
 * @returns The refusal.
 */
function requestFailure(
  error: unknown,
  signal: AbortSignal,
): ClientMetadataResult {
  if (signal.aborted) return refuse('timeout', 'the fetch timed out');
  const cause = (error as { cause?: unknown } | null | undefined)?.cause;
  if (error instanceof AddressRefusedError)
    return refuse('address_refused', error.message);
  if (cause instanceof AddressRefusedError)
    return refuse('address_refused', cause.message);
  return refuse('network', String(error));
}

/**
 * The transport's answer, or the signal's reason once it fires, whichever
 * comes first, so a transport that ignores the signal can't outlast the time
 * cap. An answer arriving after the signal has its body discarded.
 *
 * @param answer - The transport's pending response.
 * @param signal - The time-limit signal.
 * @returns The response, unless the signal fires first.
 */
function beforeAbort(
  answer: Promise<Response>,
  signal: AbortSignal,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    // Once the answer has settled, a later abort's reject does nothing.
    signal.addEventListener(
      'abort',
      () => {
        reject(signal.reason as Error);
      },
      { once: true },
    );
    void answer.then((response) => {
      if (signal.aborted) discardBody(response.body);
      resolve(response);
    }, reject);
  });
}

/**
 * Fetch, check and cache a client's metadata document.
 *
 * @param clientId - The `client_id` (the document's URL).
 * @param options - The allow-list, limits and collaborators.
 * @returns The metadata, or a typed refusal.
 */
export async function fetchClientMetadata(
  clientId: string,
  options: FetchClientMetadataOptions,
): Promise<ClientMetadataResult> {
  const {
    allow,
    timeoutMs,
    maxBytes,
    fetch = httpsFetch,
    cache = sharedCache,
    now = Date.now,
  } = fetchClientMetadataOptionsSchema.parse(options);
  if (!isCimdUrl(clientId))
    return refuse('invalid_client_id', 'not a canonical https URL with a path');
  if (!matchesAllowList(clientId, allow))
    return refuse('not_allowed', 'not on the allow-list');

  const cached = cache.get(clientId, now());
  if (cached) return { ok: true, metadata: cached };

  const { hostname } = new URL(clientId);
  if (isRefusedIpLiteral(hostname))
    return refuse('address_refused', `non-public address: ${hostname}`);

  const signal = AbortSignal.timeout(timeoutMs);
  let body: Uint8Array | undefined;
  let response: Response;
  try {
    response = await beforeAbort(
      fetch(clientId, {
        headers: { accept: 'application/json' },
        redirect: 'manual',
        signal,
      }),
      signal,
    );
    if (response.status >= 300 && response.status < 400) {
      discardBody(response.body);
      return refuseStatus('redirect', response.status);
    }
    if (response.status !== 200) {
      discardBody(response.body);
      return refuseStatus('http_status', response.status);
    }
    body = await readBoundedBody(response, maxBytes, signal);
  } catch (error) {
    return requestFailure(error, signal);
  }
  if (!body) return refuse('too_large', `over ${String(maxBytes)} bytes`);

  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
  } catch {
    return refuse('invalid_metadata', 'not JSON');
  }
  const parsed = clientMetadataSchema.safeParse(json);
  if (!parsed.success)
    return refuse('invalid_metadata', z.prettifyError(parsed.error));
  if (parsed.data.client_id !== clientId)
    return refuse('client_id_mismatch', 'client_id is not the URL fetched');

  cache.set(clientId, parsed.data, response.headers, now());
  return { ok: true, metadata: parsed.data };
}
