/**
 * The CIMD fetch's cache: client metadata kept for as long as the document's HTTP cache headers allow, within a ceiling, in a bounded in-memory map.
 *
 * In memory only. `cacheLifetimeSeconds` reads `Cache-Control` (`max-age`,
 * less `Age`; `no-store`, `no-cache` or `private`, or no `max-age`, mean not
 * cached) and caps it; the cache holds at most `maxEntries`, dropping the
 * oldest entry first.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import type { ClientMetadata } from './schemas.js';

/** The cache's limits. */
export const clientMetadataCacheOptionsSchema = z.strictObject({
  /** The longest a document is kept, whatever its headers say. */
  maxSeconds: z.number().int().nonnegative().default(3600),
  /** The most documents kept. */
  maxEntries: z.number().int().positive().default(100),
});

/** The cache's limits. */
export type ClientMetadataCacheOptions = z.input<
  typeof clientMetadataCacheOptionsSchema
>;

/** A cache of fetched client metadata, keyed by `client_id`. */
export interface ClientMetadataCache {
  /** The cached document, if still fresh at `now` (ms). */
  get(clientId: string, now: number): ClientMetadata | undefined;
  /** Keep a document fetched at `now` (ms) with its response headers. */
  set(
    clientId: string,
    metadata: ClientMetadata,
    headers: Headers,
    now: number,
  ): void;
}

/**
 * How long a response may be cached, from its `Cache-Control` and `Age`.
 *
 * @param headers - The response headers.
 * @param maxSeconds - The ceiling.
 * @returns Seconds; 0 means not cached.
 */
export function cacheLifetimeSeconds(
  headers: Headers,
  maxSeconds: number,
): number {
  const directives = (headers.get('cache-control') ?? '')
    .toLowerCase()
    .split(',')
    .map((d) => d.trim());
  if (directives.some((d) => /^(no-store|no-cache|private)\b/.test(d)))
    return 0;
  const maxAge = directives
    .map((d) => /^max-age=(\d+)$/.exec(d)?.[1])
    .find((v) => v !== undefined);
  if (maxAge === undefined) return 0;
  const age = Number(/^\d+$/.exec(headers.get('age') ?? '')?.[0] ?? 0);
  return Math.max(0, Math.min(Number(maxAge) - age, maxSeconds));
}

/**
 * Create a bounded client-metadata cache.
 *
 * @param options - The limits.
 * @returns The cache.
 */
export function createClientMetadataCache(
  options: ClientMetadataCacheOptions = {},
): ClientMetadataCache {
  const { maxSeconds, maxEntries } =
    clientMetadataCacheOptionsSchema.parse(options);
  const entries = new Map<
    string,
    { metadata: ClientMetadata; expiresAt: number }
  >();
  return {
    get(clientId, now) {
      const entry = entries.get(clientId);
      if (!entry) return undefined;
      if (entry.expiresAt > now) return entry.metadata;
      entries.delete(clientId);
      return undefined;
    },
    set(clientId, metadata, headers, now) {
      const seconds = cacheLifetimeSeconds(headers, maxSeconds);
      entries.delete(clientId);
      if (seconds === 0) return;
      entries.set(clientId, { metadata, expiresAt: now + seconds * 1000 });
      for (const oldest of entries.keys()) {
        if (entries.size <= maxEntries) break;
        entries.delete(oldest);
      }
    },
  };
}
