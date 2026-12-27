/**
 * `record` (`POST /api/record`, the MCP tool `server_record`; Claude plugin spec §4.13, Decisions 66, 179, 182): an insider files what a conversation settled. The access hook admits only an `mcp` bearer at `write` or above, a grant or an MCP key; an insider whose own `deny` covers `/event` is refused (server spec 3.23, Design 4). The handler stamps `receivedAt` per `recordId`, posts `jeeves.claude.record` to the insider routes as that bearer's insider, and answers the route that took it. Writes the record-id file, the queue and the event log.
 *
 * @packageDocumentation
 */

import { Forbidden, OutOfScope } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { bearerRequiredError } from '../../api/identityAccess.js';
import { maySendEvents } from '../../auth/eventScope.js';
import { isConnector } from '../../auth/transcriptPass.js';
import { getConfig } from '../../config/index.js';
import { dispatchEvent } from '../../services/eventDispatch.js';
import { receivedAtFor } from '../../services/recordIds.js';

/** The event type a record is posted as. */
export const RECORD_EVENT_TYPE = 'jeeves.claude.record';

/** `record`: file a record as the bearer's insider. */
export const recordHandlers: HandlersFor<'record'> = {
  record: async ({ body }, request) => {
    // Defence in depth: the access hook admits only these two bearers.
    const identity = request.access?.identity;
    if (!isConnector(identity))
      throw new Forbidden(bearerRequiredError('write'));
    if (!maySendEvents(getConfig(), identity.email)) throw new OutOfScope();
    const receivedAt = receivedAtFor(
      getConfig().eventQueuePath,
      identity.email,
      body.recordId,
    );
    const matched = await dispatchEvent(
      // The stamp adds receivedAt to what the command reads.
      { type: RECORD_EVENT_TYPE, v: 1, ...body },
      { insider: identity.email, via: identity.kind, receivedAt },
    );
    return ok({ matched, recordId: body.recordId, receivedAt });
  },
};
