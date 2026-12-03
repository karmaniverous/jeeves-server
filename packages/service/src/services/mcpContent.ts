/**
 * The MCP content recipes (`@karmaniverous/jeeves-server-mcp`) evaluated at runtime: each call reads the installed packages fresh (global first, then the server's own), so an updated content package reaches the next call with no server release or restart; a missing part is left out or falls back, never failing the request. Reads package files; logs through the given logger.
 *
 * @packageDocumentation
 */

import { composeContent, type ContentLogger } from '@karmaniverous/jeeves';
import { SERVER_GUIDE } from '@karmaniverous/jeeves-server-mcp';

/**
 * The jeeves-server guide for MCP clients, as of now.
 *
 * @param logger - Where content warnings go (a request's or the app's log).
 * @returns The guide (Markdown).
 */
export function serverGuide(logger: ContentLogger): Promise<string> {
  return composeContent(SERVER_GUIDE, {
    context: 'runtime',
    from: import.meta.url,
    logger,
  });
}
