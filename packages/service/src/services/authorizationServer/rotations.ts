/**
 * The 30-second memory of refresh rotations (Decision 130): for each grant, the pair its last rotation issued, kept against the refresh token it replaced, so a retry or a second tab presenting that token within the grace gets the same pair again. Memory only: a restart forgets it, and a refresh inside the grace then rotates again (Decision 154). Pure apart from its own map.
 *
 * @packageDocumentation
 */

import type { TokenPair } from './grants.js';

/** The reuse grace after a rotation (ms). */
export const REFRESH_GRACE_MS = 30_000;

/** The rotation memory. */
export interface RecentRotations {
  /**
   * Remember the pair a rotation issued for a grant.
   *
   * @param grantId - The grant.
   * @param replacedHash - The hash of the refresh token it replaced.
   * @param pair - The pair it issued.
   * @param until - When the grace ends (ms).
   */
  remember(
    grantId: string,
    replacedHash: string,
    pair: TokenPair,
    until: number,
  ): void;
  /** The pair remembered for a grant and a replaced token, inside its grace. */
  recall(
    grantId: string,
    replacedHash: string,
    now: number,
  ): TokenPair | undefined;
  /** Forget a grant's rotation (it ended). */
  forget(grantId: string): void;
}

/** One remembered rotation. */
interface Rotation {
  replacedHash: string;
  pair: TokenPair;
  until: number;
}

/**
 * A new, empty rotation memory.
 *
 * @returns The memory.
 */
export function createRecentRotations(): RecentRotations {
  const rotations = new Map<string, Rotation>();
  return {
    remember: (grantId, replacedHash, pair, until) => {
      rotations.set(grantId, { replacedHash, pair, until });
    },
    recall: (grantId, replacedHash, now) => {
      const rotation = rotations.get(grantId);
      if (!rotation || now >= rotation.until) return undefined;
      return rotation.replacedHash === replacedHash ? rotation.pair : undefined;
    },
    forget: (grantId) => {
      rotations.delete(grantId);
    },
  };
}
