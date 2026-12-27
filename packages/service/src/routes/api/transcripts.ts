/**
 * The transcript routes (server spec 3.23, Design 16): `sharing` (`POST /api/transcript-sharing`, the MCP tool `server_sharing`), where Claude asks whether a session's transcript is kept here and passes on what the person chose; `transcriptSetting` (`PUT /api/transcript-setting`), where a browser session changes its insider's own settings on the Connect page; and `transcriptPass` (`POST /api/transcript-pass`), where the Claude plugin's hooks trade the ticket of that answer for a pass. The access hook admits only a connector, a grant at any level or an MCP key, to the first; the ticket is the second's credential. Reads and writes the sharing file.
 *
 * @packageDocumentation
 */

import {
  ConfirmationRequired,
  Forbidden,
  NotConfigured,
} from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import {
  bearerRequiredError,
  requireSession,
} from '../../api/identityAccess.js';
import {
  isConnector,
  ticketFor,
  tradeTicket,
} from '../../auth/transcriptPass.js';
import { getConfig } from '../../config/index.js';
import { instanceLabel } from '../../services/mcpInstance.js';
import { changeSettings } from '../../services/transcripts/personSettings.js';
import { askOrSet } from '../../services/transcripts/sharing.js';
import { instanceAddress } from '../../util/instanceAddress.js';

/** Neither a ticket nor a pass is for a cache to keep. */
const NO_STORE = { 'cache-control': 'no-store' };

/** Message of `SERVER_CONFIRMATION_REQUIRED` for an unconfirmed `on`. */
export const CONFIRM_ON_ERROR =
  'Nothing was changed. This would keep the transcripts here, where people with access to them can read them. Ask the user, then call again with userConfirmed: true.';

/** Message of `SERVER_NOT_CONFIGURED` without a usable `publicUrl`. */
export const NO_ADDRESS_ERROR =
  'Transcript sharing needs this server to have an HTTPS publicUrl';

/** The transcript handlers. */
export const transcriptHandlers: HandlersFor<
  'sharing' | 'transcriptPass' | 'transcriptSetting'
> = {
  sharing: ({ body }, request) => {
    const config = getConfig();
    // Defence in depth: the access hook admits only a connector.
    const identity = request.access?.identity;
    if (!isConnector(identity))
      throw new Forbidden(bearerRequiredError('read'));
    const publicUrl = instanceAddress(config.publicUrl);
    if (publicUrl === undefined) throw new NotConfigured(NO_ADDRESS_ERROR);
    if (body.set?.sharing === 'on' && body.userConfirmed !== true)
      throw new ConfirmationRequired(CONFIRM_ON_ERROR);

    const now = Date.now();
    const { session, project } = body;
    const answer = askOrSet(config, identity.email, body, now);
    return Promise.resolve(
      ok(
        {
          instance: instanceLabel(config),
          publicUrl,
          ...answer,
          ...(answer.sharing === 'on' && session !== undefined
            ? { ticket: ticketFor(config, identity, { session, project }, now) }
            : {}),
        },
        NO_STORE,
      ),
    );
  },

  transcriptSetting: ({ body }, request) => {
    const { email } = requireSession(request.access?.identity);
    return Promise.resolve(
      ok(changeSettings(getConfig(), email, body, Date.now()), NO_STORE),
    );
  },

  transcriptPass: ({ body }) =>
    Promise.resolve(
      ok(tradeTicket(getConfig(), body.ticket, Date.now()), NO_STORE),
    ),
};
