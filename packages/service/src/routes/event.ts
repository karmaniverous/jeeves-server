/**
 * The event gateway's webhook receiver, `receiveEvent` (`POST /event`).
 *
 * @packageDocumentation
 */

import { type HandlersFor, ok } from '../api/handlerTypes.js';
import { dispatchEvent } from '../services/eventDispatch.js';

/**
 * `receiveEvent` (`POST /event`, `eventKey`: the access hook verifies the
 * key). The body is a JSON object (an array or scalar is a 400, Decision
 * 14; a missing body is `{}`). With an insider's MCP key in `X-Jeeves-Event-Key`
 * (the access hook names the insider) it matches only insider routes and
 * is stamped with the insider; otherwise only the other routes (Decision
 * 171). A match is transformed and queued; an unmatched body is logged
 * (capped) and still answered 200, so webhooks aren't retried or disabled.
 */
export const eventHandlers: HandlersFor<'receiveEvent'> = {
  receiveEvent: async ({ body }, request) => {
    const insider = request.eventInsider;
    const matched = await dispatchEvent(
      body,
      insider === undefined ? undefined : { insider, via: 'mcpKey' },
    );
    return ok({ matched });
  },
};
