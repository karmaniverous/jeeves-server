/**
 * The insider an `X-Jeeves-Event-Key` header names (Decisions 171, 174): an insider's MCP key, whatever the insider's scopes, read at `/event` and, when the request has no other credential, on the downloads (Decision 231), because a cloud environment adds it to every request to the instance. A header that is no insider's MCP key is refused, with no fallback to the URL key: only Jeeves clients send it (the name is Jeeves's own because other services send an `X-Event-Key` with their webhooks). Pure, over the configured insiders.
 *
 * @packageDocumentation
 */

import { Unauthorized } from '../api/errors.js';
import type { ResolvedInsider, RuntimeConfig } from '../config/types.js';
import { insiderByMcpKey } from './insiderByMcpKey.js';

/** The header an insider's MCP key travels in at `/event` and on the downloads (lower case, as Node gives headers). */
export const EVENT_KEY_HEADER = 'x-jeeves-event-key';

/** Message of `SERVER_UNAUTHORIZED` for an `X-Jeeves-Event-Key` that is no insider's MCP key. */
export const INVALID_EVENT_KEY_ERROR = 'Invalid X-Jeeves-Event-Key';

/**
 * The insider whose MCP key an `X-Jeeves-Event-Key` header carries.
 *
 * @param config - Runtime config.
 * @param header - The header as received (repeated: an array, refused).
 * @returns The insider.
 * @throws `SERVER_UNAUTHORIZED` (401) when it is no insider's MCP key.
 */
export function eventInsiderFor(
  config: RuntimeConfig,
  header: string | string[],
): ResolvedInsider {
  const insider =
    typeof header === 'string'
      ? insiderByMcpKey(config, header.trim())
      : undefined;
  if (!insider) throw new Unauthorized(INVALID_EVENT_KEY_ERROR);
  return insider;
}
