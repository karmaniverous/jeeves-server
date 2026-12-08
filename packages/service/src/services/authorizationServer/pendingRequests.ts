/**
 * Pending authorization requests (spec 3.19 §5.1 point 3, point 4): an authorize request whose client and redirect URI were validated, kept for 15 minutes (long enough for a magic-link email) under a random id that the short `returnTo` URL `/oauth2/authorize/continue?request=<id>` carries through sign-in. At most 1,000 are held: storing another drops the oldest, so authorize requests made before anyone signs in can't grow memory without bound. Rendering the consent page stores the request again, bound to the signed-in insider (and so the newest); the consent `POST` consumes it, so a request is allowed or denied once. Memory only.
 *
 * @packageDocumentation
 */

import { randomBytes } from 'node:crypto';

import {
  permissionSchema,
  resourceIdSchema,
} from '@karmaniverous/jeeves-server-core';
import { z } from 'zod';

import { createTtlStateMap } from '../ttlStateMap.js';

/** How long a pending request waits for sign-in and consent (ms). */
export const PENDING_REQUEST_TTL_MS = 15 * 60_000;

/** The most pending requests held at once. */
export const PENDING_REQUEST_MAX = 1000;

/** A validated authorize request, waiting for sign-in and consent. */
export const pendingRequestSchema = z.object({
  /** The client's `client_id`. */
  clientId: z.string().min(1),
  /** The client's name, for the consent page and the grant. */
  clientName: z.string().min(1),
  /** The host of its `client_id` (Decision 163); absent for a static client. */
  clientHost: z.string().min(1).optional(),
  /** The redirect URI, validated against the client's registration. */
  redirectUri: z.string().min(1),
  /** The client's `state`, sent back with the answer. */
  state: z.string().optional(),
  /** The PKCE S256 challenge. */
  codeChallenge: z.string().min(1),
  /** The resource the grant is for. */
  resource: resourceIdSchema,
  /** The highest level the client asked for (all three when it asked none). */
  maxPermission: permissionSchema,
  /** The insider the consent page was shown to, once it was. */
  insider: z.string().optional(),
});

/** A pending request. */
export type PendingRequest = z.infer<typeof pendingRequestSchema>;

/** The pending requests of the running authorization server. */
export interface PendingRequests {
  /**
   * Hold a new request.
   *
   * @returns Its id (16 random bytes, base64url).
   */
  store(request: PendingRequest): string;
  /** A request by id, still pending (not consumed). */
  get(id: string): PendingRequest | undefined;
  /**
   * Store a request again, bound to the insider the consent page is shown
   * to; its 15 minutes start again.
   *
   * @returns The bound request, or undefined when it is gone.
   */
  bind(id: string, insider: string): PendingRequest | undefined;
  /** Take a request out, once. */
  consume(id: string): PendingRequest | undefined;
  /** How many are held. */
  readonly size: number;
}

/**
 * A new, empty set of pending requests.
 *
 * @param maxEntries - The most held at once (tests).
 * @returns The set.
 */
export function createPendingRequests(
  maxEntries = PENDING_REQUEST_MAX,
): PendingRequests {
  const map = createTtlStateMap<PendingRequest>(
    PENDING_REQUEST_TTL_MS,
    maxEntries,
  );
  return {
    store: (request) => {
      const id = randomBytes(16).toString('base64url');
      map.store(id, request);
      return id;
    },
    get: (id) => map.peek(id) ?? undefined,
    bind: (id, insider) => {
      const request = map.peek(id);
      if (!request) return undefined;
      const bound = { ...request, insider: insider.toLowerCase() };
      map.store(id, bound);
      return bound;
    },
    consume: (id) => map.consume(id) ?? undefined,
    get size() {
      return map.size;
    },
  };
}
