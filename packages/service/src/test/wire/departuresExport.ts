/**
 * Approved wire departures for exports, the export cache, standalone diagram exports and public content: each departing scenario, what the branch base sent, and the decision that allows the change. Empty for 3.17.0: the baseline is 3.16.1 (`main` at `5d4bed4`) itself, so no 3.16 departure applies; later 3.17 tasks add entries here. Pure data.
 *
 * @packageDocumentation
 */

import type { WireDeparture } from './departuresCommon.js';

/** Departures of the export, export-cache, diagram-export and public-content scenarios. */
export const DEPARTURES_EXPORT: Readonly<Record<string, WireDeparture>> = {};
