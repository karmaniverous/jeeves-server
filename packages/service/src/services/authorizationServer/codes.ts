/**
 * Authorization codes (spec 3.19 §5.1 point 5): 32 random bytes, base64url, kept only as their SHA-256, each bound to the client, redirect URI, PKCE challenge, resource, level and insider of the consent that issued it. A code is exchanged once, within 60 seconds. Its first presentation uses it up, whatever the outcome; it is remembered for 10 minutes after that, so a second presentation is seen as such and the grant the first one created is revoked (RFC 6749 §4.1.2). Memory only.
 *
 * @packageDocumentation
 */

import {
  permissionSchema,
  resourceIdSchema,
} from '@karmaniverous/jeeves-server-core';
import { z } from 'zod';

import { createTtlStateMap } from '../ttlStateMap.js';
import { newOpaqueToken, tokenHash } from './tokens.js';

/** How long a code may be exchanged (ms). */
export const CODE_TTL_MS = 60_000;

/** How long a code is remembered after it was issued (ms). */
export const CODE_MEMORY_MS = 10 * 60_000;

/** The most codes remembered at once. */
export const CODE_MAX = 1000;

/** What a code is bound to: the consent that issued it. */
export const codeBindingSchema = z.object({
  /** The client's `client_id`. */
  clientId: z.string().min(1),
  /** The client's name. */
  clientName: z.string().min(1),
  /** The redirect URI the code was sent to. */
  redirectUri: z.string().min(1),
  /** The PKCE S256 challenge. */
  codeChallenge: z.string().min(1),
  /** The resource. */
  resource: resourceIdSchema,
  /** The level the insider chose. */
  permission: permissionSchema,
  /** The insider who allowed it. */
  insider: z.string().min(1),
  /** Whether the client asked for `offline_access`. */
  offlineAccess: z.boolean(),
});

/** What a code is bound to. */
export type CodeBinding = z.infer<typeof codeBindingSchema>;

/** A code presented at the token endpoint. */
export type CodeRedemption =
  /** Its first presentation, in time: exchange it. */
  | { status: 'fresh'; binding: CodeBinding; issuedAt: number }
  /** Presented before: revoke the grant its first use created, if any. */
  | { status: 'used'; grantId?: string }
  /** Never issued, forgotten, or presented too late. */
  | { status: 'unknown' };

/** The codes of the running authorization server. */
export interface AuthorizationCodes {
  /**
   * Issue a code for a consent.
   *
   * @returns The code: sent to the client once, never kept.
   */
  issue(binding: CodeBinding, now: number): string;
  /** Present a code: its first presentation uses it up. */
  redeem(code: string, now: number): CodeRedemption;
  /**
   * Remember the grant a code's exchange created.
   *
   * @returns Whether the code was presented again while the grant was being
   *   created: the caller then revokes it at once.
   */
  recordGrant(code: string, grantId: string): boolean;
}

/** One remembered code. */
interface CodeEntry {
  binding: CodeBinding;
  issuedAt: number;
  used: boolean;
  grantId?: string;
  /** Presented again before its grant was recorded. */
  replayed?: boolean;
}

/**
 * A new, empty set of codes.
 *
 * @returns The set.
 */
export function createAuthorizationCodes(): AuthorizationCodes {
  const map = createTtlStateMap<CodeEntry>(CODE_MEMORY_MS, CODE_MAX);
  return {
    issue: (binding, now) => {
      const code = newOpaqueToken();
      map.store(tokenHash(code), { binding, issuedAt: now, used: false });
      return code;
    },
    redeem: (code, now) => {
      const entry = map.peek(tokenHash(code));
      if (!entry) return { status: 'unknown' };
      if (entry.used) {
        entry.replayed = entry.grantId === undefined;
        return { status: 'used', grantId: entry.grantId };
      }
      // Used up now, before any check, so a racing second presentation
      // sees it used.
      entry.used = true;
      if (now - entry.issuedAt >= CODE_TTL_MS) return { status: 'unknown' };
      return {
        status: 'fresh',
        binding: entry.binding,
        issuedAt: entry.issuedAt,
      };
    },
    recordGrant: (code, grantId) => {
      const entry = map.peek(tokenHash(code));
      if (!entry) return false;
      entry.grantId = grantId;
      return entry.replayed === true;
    },
  };
}
