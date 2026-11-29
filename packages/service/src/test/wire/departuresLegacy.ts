/**
 * Approved wire departures for the legacy `POST /rotate-key` and `GET /share` routes (#292): each departing scenario, what the branch base sent, and the decision that allows the change. Empty for 3.17.0: the baseline is 3.16.1 (`main` at `5d4bed4`) itself, so no 3.16 departure applies; later 3.17 tasks add entries here. Pure data.
 *
 * @packageDocumentation
 */

import type { WireDeparture } from './departuresCommon.js';

/** Departures of the legacy rotate-key and share scenarios. */
export const DEPARTURES_LEGACY: Readonly<Record<string, WireDeparture>> = {};
