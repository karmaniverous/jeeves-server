/**
 * Approved wire departures for the service and machine routes (`/status`, `/health`, `/config`, `/config/apply`, `/key`, `/insider-key`, `POST /event`) and the browser routes: each departing scenario, what the branch base sent, and the decision that allows the change. Empty for 3.17.0: the baseline is 3.16.1 (`main` at `5d4bed4`) itself, so no 3.16 departure applies; later 3.17 tasks add entries here. Pure data.
 *
 * @packageDocumentation
 */

import type { WireDeparture } from './departuresCommon.js';

/** Departures of the service, machine and browser scenarios. */
export const DEPARTURES_SERVICE: Readonly<Record<string, WireDeparture>> = {};
