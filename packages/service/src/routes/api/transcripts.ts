/**
 * The transcript routes (server spec 3.23, Designs 16 and 19): `sharing` (`POST /api/transcript-sharing`, the MCP tool `server_sharing`), where Claude asks whether a session's transcript is kept here and passes on what the person chose; `transcriptSetting` (`PUT /api/transcript-setting`), where a browser session changes its insider's own settings on the Connect page; `transcriptPass` (`POST /api/transcript-pass`), where the Claude plugin's hooks trade the ticket of that answer for a pass; and `transcript` (`POST /api/transcript`, the MCP tool `server_transcript`), where Claude sends the conversation itself, where a project's main chat shuts the plugin's hooks off and where they failed. The access hook admits only a connector, a grant at any level or an MCP key, to the first and the last; the ticket is `transcriptPass`'s credential. Reads and writes the sharing file.
 *
 * @packageDocumentation
 */

import type { SharingState } from '@karmaniverous/jeeves-server-core';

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
import type { Identity } from '../../auth/credentials.js';
import {
  type Connector,
  isConnector,
  ticketFor,
  tradeTicket,
} from '../../auth/transcriptPass.js';
import { getConfig } from '../../config/index.js';
import { instanceLabel } from '../../services/mcpInstance.js';
import { TRANSCRIPT_ROUTE } from '../../services/transcripts/allowed.js';
import { chunkOf } from '../../services/transcripts/messages.js';
import { changeSettings } from '../../services/transcripts/personSettings.js';
import { receiveOwn } from '../../services/transcripts/receive.js';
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

/** Message of `SERVER_NOT_CONFIGURED` for a transcript no route files. */
export const NO_ROUTE_ERROR = `This server's ${TRANSCRIPT_ROUTE} route didn't take the transcript. Nothing was stored.`;

/** What Claude is told of messages that weren't stored: the check's answer then stops the plugin. */
const notStored = (sharing: SharingState): string =>
  `Nothing of this conversation was stored just now: saving it stands at "${sharing}" on this instance. Call this instance's server_sharing once, as at the start of the session and without set, and follow what comes of it.`;

/** Defence in depth: the access hook admits only a connector. */
function connectorOf(identity: Identity | undefined): Connector {
  if (!isConnector(identity)) throw new Forbidden(bearerRequiredError('read'));
  return identity;
}

/** The transcript handlers. */
export const transcriptHandlers: HandlersFor<
  'sharing' | 'transcript' | 'transcriptPass' | 'transcriptSetting'
> = {
  sharing: ({ body }, request) => {
    const config = getConfig();
    const identity = connectorOf(request.access?.identity);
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

  transcript: async ({ body }, request) => {
    const connector = connectorOf(request.access?.identity);
    const { session, project } = body;
    const now = new Date().toISOString();
    const { sharing, matched } = await receiveOwn(
      getConfig(),
      connector,
      { session, project },
      chunkOf(body, now),
    );
    const stored = sharing === 'on';
    if (stored && matched !== TRANSCRIPT_ROUTE)
      throw new NotConfigured(NO_ROUTE_ERROR);
    return ok(
      { stored, sharing, ...(stored ? {} : { message: notStored(sharing) }) },
      NO_STORE,
    );
  },

  transcriptPass: ({ body }) =>
    Promise.resolve(
      ok(tradeTicket(getConfig(), body.ticket, Date.now()), NO_STORE),
    ),
};
