/**
 * Approved wire departures for the service and machine routes (`/status`, `/health`, `/config`, `/config/apply`, `/key`, `/insider-key`, `POST /event`) and the browser routes: each departing scenario, what the branch base sent, and the decision that allows the change. The baseline is 3.16.1 (`main` at `5d4bed4`) itself, so only 3.17 departures appear. Pure data.
 *
 * @packageDocumentation
 */

import {
  D283_FORMATS,
  D294_OAUTH_TITLE,
  D298_IS_ADMIN,
  T7_CONFIG_KEYS,
  type WireDeparture,
} from './departuresCommon.js';

/** A departure several scenarios share; each pins its own record. */
type SharedDeparture = Omit<WireDeparture, 'recordSha256'>;

/** A shared departure for one scenario, pinned to its record's hash. */
const pinned = (
  departure: SharedDeparture,
  recordSha256: string,
): WireDeparture => ({ ...departure, recordSha256 });

/** `/status` with its export lists computed (#283). */
const STATUS_EXPORTS: SharedDeparture = {
  before:
    '200 with hard-coded health.exports: directories ["zip"], diagrams ["svg","png"]; now directories ["zip","tar"] and diagrams ["svg","png","pdf"] (Mermaid PDF; PlantUML PDF and EPS too with a local jar)',
  allowedBy: D283_FORMATS,
  status: 200,
};

/** The OAuth callback page titled with the server's branding name (#294). */
const OAUTH_TITLE: SharedDeparture = {
  before:
    '400 page titled "Jeeves Server — Authorization Error" whatever branding.name says; now titled with branding.name ("Wire — Authorization Error")',
  allowedBy: D294_OAUTH_TITLE,
  status: 400,
};

/** `authStatus` reports whether the caller is an admin (#298, Decision 74). */
const AUTH_IS_ADMIN: SharedDeparture = {
  before:
    '200 without isAdmin; now with isAdmin: true for an unscoped insider session or unscoped machine key, false otherwise',
  allowedBy: D298_IS_ADMIN,
  status: 200,
};

/** The running config gains the 3.17 settings (T7). */
const CONFIG_KEYS: SharedDeparture = {
  before:
    '200 with the running config as 3.16.1 resolved it; now without eventsLog (the separate webhook events log is gone: its entries go to the event log at eventLogPath) and ending with mcp, files, diagrams and browse with their defaults, diagrams.render.maxConcurrent included (T29) (redacted as before; an insider MCP seed is redacted too)',
  allowedBy: T7_CONFIG_KEYS,
  status: 200,
};

/** Departures of the service, machine and browser scenarios. */
export const DEPARTURES_SERVICE: Readonly<Record<string, WireDeparture>> = {
  status: pinned(
    STATUS_EXPORTS,
    'a3df0916aedb1fe223537d8bd2375ac5b958fbf1d00b952ac413fd04d7d1c911',
  ),
  'status insider key': pinned(
    STATUS_EXPORTS,
    'a3df0916aedb1fe223537d8bd2375ac5b958fbf1d00b952ac413fd04d7d1c911',
  ),
  'oauth callback error': pinned(
    OAUTH_TITLE,
    'ff80d5447fe4556a3bdec75d500a3fa0861f234374d5850434ab39eab9fec5bd',
  ),
  'oauth callback unknown state': pinned(
    OAUTH_TITLE,
    '7422b372b260c03a8faa73e22057a7129fd16d7a24eeb4af70e8f52239a1304e',
  ),
  'oauth callback no params': pinned(
    OAUTH_TITLE,
    '149542a9f9596254c7de2c0bf7447584700c30c86042bdcf15258ddb9cdfb6c5',
  ),
  'authStatus session': pinned(
    AUTH_IS_ADMIN,
    'd2eb85ced3f7163c5662dfd6508a2ea8aa06aa1c398695d2aa66e7826afc05d9',
  ),
  'authStatus scoped session': pinned(
    AUTH_IS_ADMIN,
    'b081daee8ff8885b6a31a162d164be8b5089a7d039a1d09486c057112bf7b5f4',
  ),
  'authStatus machine key': pinned(
    AUTH_IS_ADMIN,
    '5c5751bb47d7a2028444e11293349a8d2b0e3f5463a6b72a5bd08c621d9826ad',
  ),
  'config session': pinned(
    CONFIG_KEYS,
    '6b30ae3c7b7b53e3d6864921276bab7fc42bc71350c39ea3e7a6e7518c2fb5f8',
  ),
  'configApply unknown key': pinned(
    CONFIG_KEYS,
    '1a21bde278accb1bcfa792cc91040b46a107d255ae105d8744a9ed4b23fc30a1',
  ),
  'configApply valid patch (temp config)': pinned(
    CONFIG_KEYS,
    'bef9ac5a4305ce2ab7a551e23b145fa0317e4b08a1bb152877dccab00fabbefd',
  ),
  'authStatus path share': pinned(
    AUTH_IS_ADMIN,
    '5833589fadaa3f96f5996c3e4ae4cb4a76fbddbdc869182a12718b74b87a0da1',
  ),
};
