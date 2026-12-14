/**
 * The insider an `X-Event-Key` header names (Decisions 171, 174): read at `/event` alone, it is an insider's MCP key, whatever the insider's scopes. A header that is no insider's MCP key is refused, with no fallback to the URL key. Pure, over the configured insiders.
 *
 * @packageDocumentation
 */

import { computeMcpKey } from '@karmaniverous/jeeves-server-core';

import { Unauthorized } from '../api/errors.js';
import type { RuntimeConfig } from '../config/types.js';
import { timingSafeEqual } from '../util/crypto.js';

/** The header an insider's MCP key travels in at `/event` (lower case, as Node gives headers). */
export const EVENT_KEY_HEADER = 'x-event-key';

/** Message of `SERVER_UNAUTHORIZED` for an `X-Event-Key` that is no insider's MCP key. */
export const INVALID_EVENT_KEY_ERROR = 'Invalid X-Event-Key';

/**
 * The insider whose MCP key an `X-Event-Key` header carries.
 *
 * @param config - Runtime config.
 * @param header - The header as received (repeated: an array).
 * @returns The insider's email.
 * @throws `SERVER_UNAUTHORIZED` (401) when it is no insider's MCP key.
 */
export function eventInsiderFor(
  config: RuntimeConfig,
  header: string | string[],
): string {
  const key = typeof header === 'string' ? header.trim() : '';
  const insider = key
    ? config.resolvedInsiders.find(
        (ri) =>
          ri.mcpSeed !== undefined &&
          timingSafeEqual(key, computeMcpKey(ri.mcpSeed)),
      )
    : undefined;
  if (!insider) throw new Unauthorized(INVALID_EVENT_KEY_ERROR);
  return insider.email;
}
