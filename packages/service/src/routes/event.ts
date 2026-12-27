/**
 * The event gateway's webhook receiver, `receiveEvent` (`POST /event`).
 *
 * @packageDocumentation
 */

import { type HandlersFor, ok } from '../api/handlerTypes.js';
import { getConfig } from '../config/index.js';
import { dispatchEvent } from '../services/eventDispatch.js';
import {
  receiveWithKey,
  receiveWithPass,
} from '../services/transcripts/receive.js';

/**
 * `receiveEvent` (`POST /event`, `eventKey`: the access hook verifies the
 * key). The body is a JSON object (an array or scalar is a 400, Decision
 * 14; a missing body is `{}`). With an insider's MCP key in `X-Jeeves-Event-Key`
 * (the access hook names the insider) it matches only insider routes and
 * is stamped with the insider; otherwise only the other routes (Decision
 * 171). A match is transformed and queued; an unmatched body is logged
 * (capped) and still answered 200, so webhooks aren't retried or disabled.
 * With a transcript pass it takes that session's transcript alone, while
 * sharing is on (`services/transcripts/receive.ts`).
 */
export const eventHandlers: HandlersFor<'receiveEvent'> = {
  receiveEvent: async ({ body }, request) => {
    const { transcriptPass, eventInsider } = request;
    if (transcriptPass)
      // The answer can carry a new pass: no cache keeps it.
      return ok(await receiveWithPass(getConfig(), transcriptPass, body), {
        'cache-control': 'no-store',
      });
    if (eventInsider !== undefined)
      return ok(await receiveWithKey(getConfig(), eventInsider, body));
    return ok({ matched: await dispatchEvent(body) });
  },
};
