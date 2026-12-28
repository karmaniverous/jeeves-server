/**
 * What happens to a Claude transcript chunk at `/event` and through the connector (server spec 3.23, Designs 5, 16 and 18). Where sharing is off nothing of it is stored, logged or queued. With a pass, only the pass's own session is taken, the person is the pass's (never the body's `participant`), and the answer says where sharing stands and brings a new pass when the old one is more than a day old. Through the connector (`transcript`) it is taken as with a pass, for the connector's own person. With an MCP key at `/event` the session is taken unless the person whose session it is turned sharing off or may not send, since that key is itself a yes; a chunk sharing keeps from being stored is answered like a stored one, because plugins before 3.23.0 would send it again forever. Writes the queue, the event log and the sharing file.
 *
 * @packageDocumentation
 */

import type { ServerResponse } from '@karmaniverous/jeeves-server-core';

import { Forbidden } from '../../api/errors.js';
import { maySendEvents } from '../../auth/eventScope.js';
import {
  type Connector,
  type HeldPass,
  type PassSession,
  renewedPass,
} from '../../auth/transcriptPass.js';
import type { RuntimeConfig } from '../../config/types.js';
import { dispatchEvent } from '../eventDispatch.js';
import { participantOf } from '../eventIdentity.js';
import { matchEvent } from '../eventMatch.js';
import { setTo, sharingOf } from './sharing.js';

/** The event type of a transcript chunk (Claude plugin spec §4.13). */
export const TRANSCRIPT_TYPE = 'jeeves.claude.transcript';

/** Message of `SERVER_FORBIDDEN` for anything but the pass's transcript. */
export const PASS_SESSION_ERROR =
  "This pass files its own session's transcript only";

/** An event's body. */
type Body = Record<string, unknown>;

/** `/event`'s answer. */
type Answer = ServerResponse<'receiveEvent'>;

/**
 * Take an event sent with an insider's MCP key.
 *
 * @param config - Runtime config.
 * @param insider - The key's insider.
 * @param body - The event.
 * @returns The answer.
 */
export async function receiveWithKey(
  config: RuntimeConfig,
  insider: string,
  body: Body,
): Promise<Answer> {
  const sender = { insider, via: 'mcpKey' } as const;
  const { type, sessionId } = body;
  if (type !== TRANSCRIPT_TYPE)
    return { matched: await dispatchEvent(body, sender) };
  // In a shared cloud environment the key is one person's and the session
  // another's, whose setting and own deny count.
  const person =
    participantOf(config.resolvedInsiders, body.participant) ?? insider;
  // Without a session, which no released plugin sends, their own setting.
  const session = typeof sessionId === 'string' ? sessionId : undefined;
  if (
    !maySendEvents(config, person) ||
    setTo(config, person, { session }, Date.now()) === 'off'
  )
    return { matched: matchEvent(body, true)?.name ?? null };
  const transcript = session && { insider: person, session };
  return {
    matched: await dispatchEvent(body, {
      ...sender,
      ...(transcript ? { transcript } : {}),
    }),
  };
}

/**
 * Take a chunk of a connector's own session, while its person has sharing on.
 *
 * @param config - Runtime config.
 * @param connector - The person's grant or MCP key.
 * @param place - The session and its project.
 * @param body - The chunk; its `participant` is ignored.
 * @returns The route that took it, and where sharing stands.
 */
export async function receiveOwn(
  config: RuntimeConfig,
  { email: insider, kind: via }: Connector,
  { session, project }: PassSession,
  body: Body,
): Promise<Required<Pick<Answer, 'matched' | 'sharing'>>> {
  const place = { session, project };
  const sharing = sharingOf(config, insider, place, Date.now());
  const matched =
    sharing === 'on'
      ? await dispatchEvent(
          { ...body, participant: null },
          { insider, via, transcript: { insider, ...place } },
        )
      : null;
  return { matched, sharing };
}

/**
 * Take an event sent with a pass.
 *
 * @param config - Runtime config.
 * @param held - The pass.
 * @param body - The event.
 * @returns The answer.
 * @throws `SERVER_FORBIDDEN` (403) when it isn't the pass's transcript.
 */
export async function receiveWithPass(
  config: RuntimeConfig,
  held: HeldPass,
  body: Body,
): Promise<Answer> {
  if (body.type !== TRANSCRIPT_TYPE || body.sessionId !== held.session)
    throw new Forbidden(PASS_SESSION_ERROR);
  const taken = await receiveOwn(config, held.connector, held, body);
  const pass = renewedPass(config, held, Date.now());
  return { ...taken, ...(pass ? { pass } : {}) };
}
