/**
 * Dispatching an event to its route (Decision 171, 182; plugin spec §4.7, §4.13): match the body on its side (an insider's or a webhook's), transform it with the route's map and queue it. An insider's event gets the server's top-level `identity` and `receivedAt` after the map, replacing any the body or the map produced, so the drain can trust them. An unmatched body is logged, capped, except an insider's (logged with the insider) and one whose `type` begins `jeeves.claude.` (a transcript or a record): their bodies are never logged. Writes the queue and the event log.
 *
 * @packageDocumentation
 */

import { getConfig } from '../config/index.js';
import type { QueuedTranscript } from '../config/types.js';
import { storedBody } from '../util/eventBody.js';
import { nowIso } from '../util/formatters.js';
import { eventIdentity, type EventVia } from './eventIdentity.js';
import { logEvent } from './eventLog.js';
import { matchEvent, transformBody } from './eventMatch.js';
import { enqueue } from './eventQueue.js';

/** The `type` prefix of the Claude plugin's events, whose bodies aren't logged. */
export const CLAUDE_EVENT_PREFIX = 'jeeves.claude.';

/** Who sent an insider's event. */
export interface EventSender {
  /** The insider's email. */
  insider: string;
  /** The credential. */
  via: EventVia;
  /** When the server received it (ISO, milliseconds); default now. */
  receivedAt?: string;
  /** A Claude transcript's session, for the queue to check again. */
  transcript?: QueuedTranscript;
}

/**
 * Log an unmatched body, capped. An insider's event is logged with the
 * insider and never its body, and so is a Claude plugin event's.
 *
 * @param body - The body.
 * @param insider - The insider who sent it; absent for a webhook.
 */
function logUnmatched(body: Record<string, unknown>, insider?: string): void {
  const { type } = body;
  const hidden =
    insider !== undefined ||
    (typeof type === 'string' && type.startsWith(CLAUDE_EVENT_PREFIX));
  logEvent({
    event: null,
    matched: false,
    ...(insider === undefined ? {} : { insider }),
    ...(hidden ? {} : storedBody(JSON.stringify(body))),
  });
}

/**
 * Match, transform and queue an event.
 *
 * @param body - The body as sent.
 * @param sender - The insider who sent it; absent for a webhook.
 * @returns The matched route's name, or null.
 */
export async function dispatchEvent(
  body: Record<string, unknown>,
  sender?: EventSender,
): Promise<string | null> {
  const match = matchEvent(body, sender !== undefined);
  if (!match) {
    logUnmatched(body, sender?.insider);
    return null;
  }
  const transformed = await transformBody(body, match.map);
  if (!sender) {
    await enqueue(match.name, match.cmd, transformed, match.timeoutMs);
    return match.name;
  }
  const { insider, via, receivedAt = nowIso(), transcript } = sender;
  const stamped = {
    ...transformed,
    identity: eventIdentity(getConfig().resolvedInsiders, body, insider, via),
    receivedAt,
  };
  await enqueue(match.name, match.cmd, stamped, match.timeoutMs, {
    insider,
    transcript,
  });
  return match.name;
}
