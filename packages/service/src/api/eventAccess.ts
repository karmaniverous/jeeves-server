/**
 * Who sends to `/event` (the access hook's `eventKey` class). The first credential of three decides alone, and one that isn't good is refused, never passed over for the next, which can be someone else's: a transcript pass (`X-Jeeves-Transcript-Pass`, server spec 3.23, Design 16); an insider's MCP key (`X-Jeeves-Event-Key`, Decision 174), unless their own `deny` covers `/event`; a webhook's `k`. Writes who it is on the request.
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';

import { EVENT_KEY_HEADER, eventInsiderFor } from '../auth/eventInsider.js';
import { eventKeyFor } from '../auth/eventKeys.js';
import { requireMaySend } from '../auth/eventScope.js';
import type { AuthQuery } from '../auth/resolve.js';
import { heldPass, TRANSCRIPT_PASS_HEADER } from '../auth/transcriptPass.js';
import { getConfig } from '../config/index.js';

/**
 * Admit a request to `/event`.
 *
 * @param request - The request.
 * @param access - Its access, which gets the sender's name.
 * @param query - The query as sent.
 * @throws `SERVER_UNAUTHORIZED` (401) when the credential isn't good;
 *   `SERVER_OUT_OF_SCOPE` (403) when the insider may not send.
 */
export function admitEvent(
  request: FastifyRequest,
  access: NonNullable<FastifyRequest['access']>,
  query: AuthQuery,
): void {
  const config = getConfig();
  const pass = request.headers[TRANSCRIPT_PASS_HEADER];
  const key = request.headers[EVENT_KEY_HEADER];
  if (pass !== undefined) {
    request.transcriptPass = heldPass(config, pass, Date.now());
    access.keyName = request.transcriptPass.connector.email;
  } else if (key !== undefined) {
    const { email } = eventInsiderFor(config, key);
    requireMaySend(config, email);
    request.eventInsider = email;
    access.keyName = email;
  } else access.keyName = eventKeyFor(config, query);
}
