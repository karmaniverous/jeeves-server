/**
 * Posts one transcript chunk to the instance's `/event` (Claude plugin spec §4.7; server spec 3.23, Design 16): with the session's pass in `X-Jeeves-Transcript-Pass`, or the MCP key in `X-Jeeves-Event-Key`, which in a cloud session the environment's proxy adds. Acknowledged only when the transcript route matched. Sends one request and follows no redirect; never logs either.
 *
 * @packageDocumentation
 */

import {
  eventAnswerSchema,
  isTranscriptAck,
} from '../../contracts/acknowledgement.js';
import { type Pass, PASS_HEADER } from '../../contracts/pass.js';
import type { SharingState } from '../../contracts/sharing.js';
import type { TranscriptChunk } from '../../contracts/transcriptChunk.js';
import type { HookFetch } from '../context.js';
import { parseJson } from '../json.js';
import type { Credential } from './permit.js';

/** The header `/event` reads an insider's key from. */
export const EVENT_KEY_HEADER = 'X-Jeeves-Event-Key';

/** How long one send waits for its answer. */
export const SEND_TIMEOUT_MS = 10_000;

/** What an answer to a send with a pass says besides. */
interface Heard {
  /** Where sharing stands. */
  sharing?: SharingState;
  /** The pass to send with from now on. */
  pass?: Pass;
}

/**
 * A send's outcome: acknowledged, or why not (an HTTP status or a reason).
 * A `network` failure says `timedOut` when the send's own timeout ended it.
 */
export type SendOutcome =
  | ({ acked: true } & Heard)
  | ({ acked: false; status: number | string; timedOut?: true } & Heard);

/**
 * The statuses that turn down one chunk's content rather than every send, so
 * that another session's may still go: a body too large for a proxy in front
 * of the instance (the instance's own limit is far above a chunk's). The
 * instance itself never turns a chunk down for its content, and a proxy's
 * other errors (400 included) usually fail every request.
 */
const CONTENT_REJECTED: ReadonlySet<number | string> = new Set([413]);

/**
 * Whether a failed send's status turns down only that chunk's content.
 *
 * @param status - The failed send's status.
 * @returns Whether a send of other content may still succeed.
 */
export const rejectsContent = (status: number | string): boolean =>
  CONTENT_REJECTED.has(status);

/** Where and how a chunk is sent. */
export interface SendTarget {
  /** The instance's public URL. */
  publicUrl: string;
  /** What it is sent with. */
  credential: Credential;
  fetch: HookFetch;
  /** How long to wait; default {@link SEND_TIMEOUT_MS}. */
  timeoutMs?: number;
}

/**
 * The header a credential travels in.
 *
 * @param credential - What a chunk is sent with.
 * @returns The header; none for the key a proxy adds.
 */
const headerOf = (credential: Credential): Record<string, string> =>
  credential.via === 'pass'
    ? { [PASS_HEADER]: credential.pass }
    : credential.via === 'local'
      ? { [EVENT_KEY_HEADER]: credential.key }
      : {};

/**
 * Sends a chunk.
 *
 * @param target - The instance, the credential and `fetch`.
 * @param chunk - The chunk.
 * @returns Acknowledged when `/event` answered 200 with the transcript
 *   route matched; otherwise the status (a redirect's too), `unmatched` for any other route or
 *   none, `invalid` for an answer that isn't one, or `network`.
 */
export const sendChunk = async (
  target: SendTarget,
  chunk: TranscriptChunk,
): Promise<SendOutcome> => {
  let response: Response;
  let text: string;
  const signal = AbortSignal.timeout(target.timeoutMs ?? SEND_TIMEOUT_MS);
  try {
    response = await target.fetch(`${target.publicUrl}/event`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...headerOf(target.credential),
      },
      body: JSON.stringify(chunk),
      // A redirect is a failure: following it would carry the key or pass elsewhere.
      redirect: 'manual',
      signal,
    });
    text = await response.text();
  } catch {
    return signal.aborted
      ? { acked: false, status: 'network', timedOut: true }
      : { acked: false, status: 'network' };
  }
  if (response.status !== 200) return { acked: false, status: response.status };
  const answer = eventAnswerSchema.safeParse(parseJson(text));
  if (!answer.success) return { acked: false, status: 'invalid' };
  const { sharing, pass } = answer.data;
  const heard: Heard = {
    ...(sharing === undefined ? {} : { sharing }),
    ...(pass === undefined ? {} : { pass }),
  };
  return isTranscriptAck(answer.data)
    ? { acked: true, ...heard }
    : { acked: false, status: 'unmatched', ...heard };
};
