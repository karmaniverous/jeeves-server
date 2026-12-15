/**
 * The MCP content recipes (`@karmaniverous/jeeves-server-mcp`) evaluated at runtime: each call reads the installed packages fresh (global first, then the server's own), so an updated content package reaches the next call with no server release or restart; a missing part is left out or falls back, never failing the request. The instructions open with the instance's name and host, and the guide ends with its orientation (`mcpInstance.ts`). Reads package files and the orientation file; logs through the given logger.
 *
 * @packageDocumentation
 */

import { composeContent, type ContentLogger } from '@karmaniverous/jeeves';
import type { ContentRecipe } from '@karmaniverous/jeeves/content';
import { SERVER_GUIDE, SERVER_RULES } from '@karmaniverous/jeeves-server-mcp';

import {
  instanceLine,
  type McpInstance,
  orientationSection,
} from './mcpInstance.js';

/** A recipe as of now, in the runtime context. */
const evaluate = (recipe: ContentRecipe, logger: ContentLogger) =>
  composeContent(recipe, {
    context: 'runtime',
    from: import.meta.url,
    logger,
  });

/**
 * The jeeves-server guide for MCP clients, as of now: the `guide` entry
 * (`server_guide`) and `/mcp`'s skill resource, with the instance's
 * **This instance** section last when the config names one.
 *
 * @param logger - Where content warnings go (a request's or the app's log).
 * @param instance - The config (left out: the guide alone).
 * @returns The guide (Markdown).
 */
export async function serverGuide(
  logger: ContentLogger,
  instance: McpInstance = {},
): Promise<string> {
  const [guide, orientation] = await Promise.all([
    evaluate(SERVER_GUIDE, logger),
    orientationSection(instance, logger),
  ]);
  return orientation ? `${guide.trimEnd()}\n\n${orientation}\n` : guide;
}

/**
 * The jeeves-server rules for MCP clients, as of now: `/mcp`'s server
 * `instructions`, their first line naming the instance.
 *
 * @param logger - Where content warnings go (the app's log).
 * @param instance - The config.
 * @returns The rules (Markdown).
 */
export async function serverRules(
  logger: ContentLogger,
  instance: McpInstance,
): Promise<string> {
  return `${instanceLine(instance)}\n\n${await evaluate(SERVER_RULES, logger)}`;
}
