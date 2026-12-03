/**
 * The MCP content recipes (`@karmaniverous/jeeves-server-mcp`) evaluated at runtime: each call reads the installed packages fresh (global first, then the server's own), so an updated content package reaches the next call with no server release or restart; a missing part is left out or falls back, never failing the request. Reads package files; logs through the given logger.
 *
 * @packageDocumentation
 */

import { composeContent, type ContentLogger } from '@karmaniverous/jeeves';
import type { ContentRecipe } from '@karmaniverous/jeeves/content';
import { SERVER_GUIDE, SERVER_RULES } from '@karmaniverous/jeeves-server-mcp';

/** A recipe as of now, in the runtime context. */
const evaluate = (recipe: ContentRecipe, logger: ContentLogger) =>
  composeContent(recipe, {
    context: 'runtime',
    from: import.meta.url,
    logger,
  });

/**
 * The jeeves-server guide for MCP clients, as of now: the `guide` entry
 * (`server_guide`) and `/mcp`'s skill resource.
 *
 * @param logger - Where content warnings go (a request's or the app's log).
 * @returns The guide (Markdown).
 */
export function serverGuide(logger: ContentLogger): Promise<string> {
  return evaluate(SERVER_GUIDE, logger);
}

/**
 * The jeeves-server rules for MCP clients, as of now: `/mcp`'s server
 * `instructions`.
 *
 * @param logger - Where content warnings go (the app's log).
 * @returns The rules (Markdown).
 */
export function serverRules(logger: ContentLogger): Promise<string> {
  return evaluate(SERVER_RULES, logger);
}
