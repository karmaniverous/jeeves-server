/**
 * Wire departures of 3.22's Connect page (Decision 212): the MCP page and its user guide move from `/mcp-key` to `/connect`, so the old addresses redirect where they served the web UI. Pure data.
 *
 * @packageDocumentation
 */

import type { WireDeparture } from './departuresCommon.js';

/** The spec part that moves the page. */
const MOVED =
  'jeeves-server 3.22.0 spec, Design 1: the MCP page becomes the Connect page, and its old addresses redirect to the new ones (Decision 212)';

/**
 * What the base sent.
 *
 * @param to - Where the page is now.
 * @returns The text.
 */
const before = (to: string): string =>
  `The reply was the web UI's page (200); 3.22 redirects to \`${to}\`, which serves it.`;

/** The Connect page's old addresses. */
export const CONNECT_DEPARTURES: Readonly<Record<string, WireDeparture>> = {
  'spa mcp page session': {
    before: before('/connect'),
    allowedBy: MOVED,
    status: 302,
    recordSha256:
      'b812ac1aa385f0a3601f56b58bda143d6ad524fd795cb5ae28522411fb58af57',
    guides: ['3.22'],
  },
  'spa mcp guide session': {
    before: before('/connect/guide'),
    allowedBy: MOVED,
    status: 302,
    recordSha256:
      'fa99e37b0a5ff11e2aa4ac3f944216fee71b404684e3c81dd10675baa1745f22',
    guides: ['3.22'],
  },
};
