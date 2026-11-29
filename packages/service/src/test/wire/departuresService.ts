/**
 * Approved wire departures for the service and machine routes (`/status`, `/health`, `/config`, `/config/apply`, `/key`, `/insider-key`, `POST /event`) and the browser routes: each departing scenario, what the branch base sent, and the decision that allows the change. The baseline is 3.16.1 (`main` at `5d4bed4`) itself, so only 3.17 departures appear. Pure data.
 *
 * @packageDocumentation
 */

import { D283_FORMATS, type WireDeparture } from './departuresCommon.js';

/** `/status` with its export lists computed (#283). */
const STATUS_EXPORTS: WireDeparture = {
  before:
    '200 with hard-coded health.exports: directories ["zip"], diagrams ["svg","png"]; now directories ["zip","tar"] and diagrams ["svg","png","pdf"] (Mermaid PDF; PlantUML PDF and EPS too with a local jar)',
  allowedBy: D283_FORMATS,
  status: 200,
};

/** Departures of the service, machine and browser scenarios. */
export const DEPARTURES_SERVICE: Readonly<Record<string, WireDeparture>> = {
  status: STATUS_EXPORTS,
  'status insider key': STATUS_EXPORTS,
};
