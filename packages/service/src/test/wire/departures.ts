/**
 * The closed list of approved wire departures from the branch-base baseline (`wire-baseline.json`): each departing scenario, what the base sent, and the spec decision that allows the change, with the error code the new body must carry. The baseline was re-recorded from the 3.18 base (3.17.0), and Version C is additive: what departs is the replies that carry the whole config, which gain the new keys `files.textMaxMb` and `files.uploadLinkTtlMinutes` (and, in 3.19, `mcp.allowedOrigins`; `departuresConfig.ts`), and in 3.19 the `authStatus` replies of an identity, which gain `via` (`departuresAuthStatus.ts`). The replies for temporary siblings (Decision 118) change too, but no recorded scenario addresses one (`guides/migrating-to-3.18.md` describes them, the `tempSibling*.test.ts` files pin them). A task that changes a reply adds a `departures<Group>.ts` module to the list merged here. Pure data.
 *
 * @packageDocumentation
 */

import { AUTH_STATUS_DEPARTURES } from './departuresAuthStatus.js';
import type { WireDeparture } from './departuresCommon.js';
import { CONFIG_DEPARTURES } from './departuresConfig.js';

export type { WireDeparture } from './departuresCommon.js';

/**
 * Merge the departure modules, refusing a scenario two modules list: an
 * object spread would let the later silently replace the earlier's
 * `allowedBy` (T30, #351 finding 21).
 *
 * @param modules - The modules' departures.
 * @returns One record of them all.
 * @throws When a scenario is listed twice.
 */
export function mergeDepartures(
  modules: readonly Readonly<Record<string, WireDeparture>>[],
): Readonly<Partial<Record<string, WireDeparture>>> {
  const merged: Record<string, WireDeparture> = {};
  for (const departures of modules)
    for (const [name, departure] of Object.entries(departures)) {
      if (name in merged)
        throw new Error(`Wire departure listed twice: ${name}`);
      merged[name] = departure;
    }
  return merged;
}

/** Approved departures by scenario name. */
export const WIRE_DEPARTURES = mergeDepartures([
  CONFIG_DEPARTURES,
  AUTH_STATUS_DEPARTURES,
]);
