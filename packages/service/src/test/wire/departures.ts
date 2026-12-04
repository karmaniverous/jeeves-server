/**
 * The closed list of approved wire departures from the branch-base baseline (`wire-baseline.json`): each departing scenario, what the base sent, and the spec decision that allows the change, with the error code the new body must carry. Pure data, split by route group.
 *
 * @packageDocumentation
 */

import type { WireDeparture } from './departuresCommon.js';
import { DEPARTURES_CONTENT } from './departuresContent.js';
import { DEPARTURES_CONTENT_SAFETY } from './departuresContentSafety.js';
import { DEPARTURES_DOCUMENTS } from './departuresDocuments.js';
import { DEPARTURES_EXPORT } from './departuresExport.js';
import { DEPARTURES_INTEGRATIONS } from './departuresIntegrations.js';
import { DEPARTURES_LEGACY } from './departuresLegacy.js';
import { DEPARTURES_READING } from './departuresReading.js';
import { DEPARTURES_SERVICE } from './departuresService.js';
import { DEPARTURES_SHARE_URL } from './departuresShareUrl.js';
import { DEPARTURES_SHARING } from './departuresSharing.js';
import { DEPARTURES_WRITE } from './departuresWrite.js';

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
  DEPARTURES_SERVICE,
  DEPARTURES_CONTENT,
  DEPARTURES_WRITE,
  DEPARTURES_EXPORT,
  DEPARTURES_SHARING,
  DEPARTURES_SHARE_URL,
  DEPARTURES_INTEGRATIONS,
  DEPARTURES_LEGACY,
  DEPARTURES_DOCUMENTS,
  DEPARTURES_CONTENT_SAFETY,
  DEPARTURES_READING,
]);
