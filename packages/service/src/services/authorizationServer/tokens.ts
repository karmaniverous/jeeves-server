/**
 * Opaque tokens (Decisions 129, 130): 32 random bytes, base64url, for access and refresh tokens alike, kept only as their SHA-256; and the in-memory access-token table, from a token's hash to its grant, resource, level and lifetime. A restart empties the table, so every access token ends and clients refresh. Pure apart from the random bytes and the table.
 *
 * @packageDocumentation
 */

import { createHash, randomBytes } from 'node:crypto';

import type { Permission, ResourceId } from '@karmaniverous/jeeves-server-core';

/** A new opaque token: 32 random bytes, base64url (43 characters). */
export const newOpaqueToken = (): string =>
  randomBytes(32).toString('base64url');

/** A new grant id: 16 random bytes, base64url (22 characters). */
export const newGrantId = (): string => randomBytes(16).toString('base64url');

/**
 * The SHA-256 of a token, in lower-case hex: all the server keeps of it.
 *
 * @param token - The token.
 * @returns Its hash.
 */
export const tokenHash = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/** What the table knows of an access token. */
export interface AccessTokenRecord {
  /** The grant it was issued for. */
  grantId: string;
  /** The resource it is for. */
  resource: ResourceId;
  /** The grant's level when it was issued. */
  permission: Permission;
  /** When it was issued (ms since the epoch). */
  issuedAt: number;
  /** When it expires (ms since the epoch). */
  expiresAt: number;
}

/** The in-memory access-token table. */
export interface AccessTokenTable {
  /**
   * Issue an access token.
   *
   * @returns The token: given to the client once, never kept.
   */
  issue(
    grant: { id: string; resource: ResourceId; permission: Permission },
    ttlSeconds: number,
    now: number,
  ): string;
  /** What the table knows of a token, by its hash; undefined when nothing. */
  lookup(token: string): AccessTokenRecord | undefined;
  /** Forget every access token of a grant (it ended). */
  dropGrant(grantId: string): void;
  /**
   * Forget the tokens that have expired by `now`.
   *
   * @returns How many were forgotten.
   */
  sweepExpired(now: number): number;
  /** How many tokens it holds. */
  readonly size: number;
}

/**
 * A new, empty access-token table.
 *
 * @returns The table.
 */
export function createAccessTokenTable(): AccessTokenTable {
  const records = new Map<string, AccessTokenRecord>();
  return {
    issue: (grant, ttlSeconds, now) => {
      const token = newOpaqueToken();
      records.set(tokenHash(token), {
        grantId: grant.id,
        resource: grant.resource,
        permission: grant.permission,
        issuedAt: now,
        expiresAt: now + ttlSeconds * 1000,
      });
      return token;
    },
    lookup: (token) => records.get(tokenHash(token)),
    dropGrant: (grantId) => {
      for (const [hash, record] of records)
        if (record.grantId === grantId) records.delete(hash);
    },
    sweepExpired: (now) => {
      let forgotten = 0;
      for (const [hash, record] of records)
        if (record.expiresAt <= now) {
          records.delete(hash);
          forgotten++;
        }
      return forgotten;
    },
    get size() {
      return records.size;
    },
  };
}
