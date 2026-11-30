/**
 * Approved wire departures for exports, the export cache, standalone diagram exports and public content: each departing scenario, what the branch base sent, and the decision that allows the change. The baseline is 3.16.1 (`main` at `5d4bed4`) itself, so only 3.17 departures appear. Pure data.
 *
 * @packageDocumentation
 */

import { D283_FORMATS, type WireDeparture } from './departuresCommon.js';

/** Departures of the export, export-cache, diagram-export and public-content scenarios. */
export const DEPARTURES_EXPORT: Readonly<Record<string, WireDeparture>> = {
  'diagramExport mermaid default cached': {
    before:
      '200 image/svg+xml, flow.svg, for ?format=bogus (SVG under the asked-for format); now 400 naming svg, png, pdf',
    allowedBy: D283_FORMATS,
    status: 400,
    recordSha256:
      'f2057e4a69b3ffdf7abf46e03d2702de83102037e2ff56505bdb724d93b47031',
    code: 'SERVER_EXPORT_UNSUPPORTED',
  },
};
