/**
 * The closed list of approved wire departures from the branch-base baseline (`wire-baseline.json`): each departing scenario, what the base sent, and the spec decision that allows the change, with the error code the new body must carry. The baseline was re-recorded from 3.21.0 for 3.22.0. A task that changes a reply adds a `departures<Group>.ts` module to the list merged here, and names it in `guides/migrating-to-3.22.md`. Pure data.
 *
 * @packageDocumentation
 */

import type { WireDeparture } from './departuresCommon.js';
import { CONNECT_DEPARTURES } from './departuresConnect.js';
import { MCP_ACCESS_DEPARTURES } from './departuresMcpAccess.js';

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
  CONNECT_DEPARTURES,
  MCP_ACCESS_DEPARTURES,
]);
