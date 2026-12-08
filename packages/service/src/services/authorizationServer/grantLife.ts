/**
 * When a grant stops counting (spec 3.19 §5.2-§5.4; Decisions 130, 143): idle for `grantIdleDays` since its last refresh, its insider gone from config (or without a login seed to sign with), or a credential of it issued before the server's or the insider's `sessionsValidFrom`. The token check, the refresh and the sweep each ask here, so refusal never waits for the sweep. Pure.
 *
 * @packageDocumentation
 */

import type { Grant } from '@karmaniverous/jeeves-server-core';

import { findInsider } from '../../auth/resolve.js';
import type { ResolvedInsider, RuntimeConfig } from '../../config/types.js';

/** A day, in milliseconds. */
const DAY_MS = 86_400_000;

/** Why a grant no longer counts. */
export type GrantRefusal = 'idle' | 'insiderRemoved' | 'cutOff';

/**
 * When a grant expires unless refreshed: `grantIdleDays` after its last
 * refresh (computed, never stored; no absolute limit).
 *
 * @param grant - The grant.
 * @param idleDays - `grantIdleDays`.
 * @returns The time (ms since the epoch).
 */
export const grantExpiresAt = (grant: Grant, idleDays: number): number =>
  Date.parse(grant.lastRefreshedAt) + idleDays * DAY_MS;

/**
 * The insider a grant belongs to, while it may still act: in config, with
 * a login seed.
 *
 * @param config - Runtime config.
 * @param grant - The grant.
 * @returns The insider, or undefined.
 */
export function grantInsider(
  config: RuntimeConfig,
  grant: Grant,
): ResolvedInsider | undefined {
  const insider = findInsider(config.resolvedInsiders, grant.insider);
  return insider?.seed ? insider : undefined;
}

/**
 * Whether a time is before a `sessionsValidFrom` cut-off.
 *
 * @param at - The time (ms since the epoch).
 * @param validFrom - The cut-off (ISO), if set.
 * @returns Whether it is.
 */
const before = (at: number, validFrom: string | undefined): boolean =>
  validFrom !== undefined && at < Date.parse(validFrom);

/**
 * Whether a credential an insider holds, issued at `issuedAt`, predates the
 * server's or the insider's `sessionsValidFrom` (spec §5.4).
 *
 * @param config - Runtime config.
 * @param insider - The insider.
 * @param issuedAt - When it was issued (ms since the epoch).
 * @returns Whether a cut-off ends it.
 */
export const cutOffEnds = (
  config: RuntimeConfig,
  insider: ResolvedInsider,
  issuedAt: number,
): boolean =>
  before(issuedAt, config.sessionsValidFrom) ||
  before(issuedAt, insider.sessionsValidFrom);

/**
 * Why a grant, or a credential of it issued at `issuedAt`, no longer
 * counts.
 *
 * @param config - Runtime config.
 * @param idleDays - `grantIdleDays`.
 * @param grant - The grant.
 * @param now - The time now (ms since the epoch).
 * @param issuedAt - When the credential presented was issued (ms).
 * @returns The reason, or undefined while it counts.
 */
export function grantRefusal(
  config: RuntimeConfig,
  idleDays: number,
  grant: Grant,
  now: number,
  issuedAt: number,
): GrantRefusal | undefined {
  if (now >= grantExpiresAt(grant, idleDays)) return 'idle';
  const insider = grantInsider(config, grant);
  if (!insider) return 'insiderRemoved';
  if (cutOffEnds(config, insider, issuedAt)) return 'cutOff';
  return undefined;
}
