/**
 * Ships the conversation a session's log holds past its acknowledged offset (Claude plugin spec §4.7, §4.13; server spec 3.23, Design 16): records the log's path under the lock, reads and sends without it, then locks again to move `acked` forward (never back), keep a new pass or count a failure. Reads and writes the state file and the log; sends requests.
 *
 * @packageDocumentation
 */

import { createHash } from 'node:crypto';

import type { StateFile } from '../../contracts/stateFile.js';
import type { TranscriptChunk } from '../../contracts/transcriptChunk.js';
import { LOCK_WAIT_MS } from '../state/lock.js';
import type { StatePaths } from '../state/paths.js';
import { type NewSession, readState, updateState } from '../state/store.js';
import { type ChunkBase, planChunks } from './chunks.js';
import type { Credential, Permit } from './permit.js';
import { readTailWith, REPLY_WAIT_MS } from './reply.js';
import { saidIn } from './said.js';
import {
  SEND_TIMEOUT_MS,
  sendChunk,
  type SendOutcome,
  type SendTarget,
} from './send.js';
import {
  mainLog,
  type ShipResult,
  withLogPath,
  withShipResult,
} from './shipState.js';

/** One session's log to ship. */
export interface ShipJob {
  paths: StatePaths;
  /** What a hook that creates the state file records. */
  session: NewSession;
  /** The log's path as the hook input gives it; the recorded one if absent. */
  path?: string;
  /** The turn's last reply, to wait for should the log lack it still. */
  reply?: string;
  /** Whose session it is, where the environment says so. */
  participant: string | null;
  /** The plugin that sends. */
  client: ChunkBase['client'];
  target: Omit<SendTarget, 'credential'>;
  /** Whether it may be sent now, and with what. Asked before each batch. */
  permit: (state: StateFile) => Promise<Permit | null>;
  /** The names of the session's other instances. */
  others: (state: StateFile) => Promise<string[]>;
  /** The time now, ISO. */
  now: () => string;
  /**
   * Stop sending at this time (milliseconds since the epoch): no chunk
   * starts later, and none waits past it.
   */
  deadline?: number;
  /** Mark the log's last chunk `final` (`SessionEnd`). */
  final?: boolean;
  /** Count a failed send in the state; default `true`. */
  countFailure?: boolean;
  /** While sharing is off, ask whether it still is. */
  looks?: boolean;
}

/**
 * Milliseconds left before a deadline.
 *
 * @param deadline - The deadline, if any (milliseconds since the epoch).
 * @returns The time left; `Infinity` without a deadline.
 */
export const timeLeft = (deadline: number | undefined): number =>
  deadline === undefined ? Infinity : deadline - Date.now();

/** The status of a pass that is no longer good. */
const REFUSED = 401;

/** What a chunk carries whatever it holds. */
const baseOf = (
  job: ShipJob,
  state: StateFile,
  credential: Credential,
): ChunkBase => ({
  type: 'jeeves.claude.transcript',
  v: 1,
  sessionId: state.sessionId,
  agentId: null,
  cwd: state.cwd,
  // With a pass the instance knows whose session it is.
  participant: credential.via === 'pass' ? null : job.participant,
  keyVia: credential.via,
  client: job.client,
});

/**
 * Sends one chunk, waiting no longer than until the deadline.
 *
 * @param job - How to send.
 * @param credential - With what.
 * @param chunk - The chunk.
 * @returns The outcome; `null` when the deadline cut it off or came before.
 */
const sendOne = async (
  job: ShipJob,
  credential: Credential,
  chunk: Parameters<typeof sendChunk>[1],
): Promise<SendOutcome | null> => {
  const left = timeLeft(job.deadline);
  if (left <= 0) return null;
  const ownTimeout = job.target.timeoutMs ?? SEND_TIMEOUT_MS;
  const outcome = await sendChunk(
    { ...job.target, credential, timeoutMs: Math.min(ownTimeout, left) },
    chunk,
  );
  // Cut off by the deadline, not the instance: not a failure. A timeout
  // set by the deadline counts even when it fires a moment before
  // `Date.now()` reaches it (timers and the wall clock aren't in step).
  return !outcome.acked &&
    outcome.status === 'network' &&
    (timeLeft(job.deadline) <= 0 ||
      (outcome.timedOut === true && left <= ownTimeout))
    ? null
    : outcome;
};

/**
 * What a send that wasn't acknowledged comes to: sharing is off, the pass is
 * no longer good, or a failure.
 *
 * @param outcome - The outcome.
 * @param credential - What it was sent with.
 * @returns What to note.
 */
const turnedDown = (
  { status, sharing }: Extract<SendOutcome, { acked: false }>,
  credential: Credential,
): Omit<ShipResult, 'acked'> =>
  sharing !== undefined && sharing !== 'on'
    ? { sharing }
    : credential.via === 'pass' && status === REFUSED
      ? { refused: credential.pass }
      : { failure: status };

/**
 * Asks whether sharing is still off, with a chunk that holds nothing.
 *
 * @param job - How to send.
 * @param state - The session's state.
 * @param credential - With what.
 * @returns What the instance said, or `null`: nothing worth noting.
 */
const look = async (
  job: ShipJob,
  state: StateFile,
  credential: Credential,
): Promise<ShipResult | null> => {
  const acked = mainLog(state)?.acked ?? 0;
  const outcome = await sendOne(job, credential, {
    ...baseOf(job, state, credential),
    offset: acked,
    endOffset: acked,
    lines: [],
    part: null,
    final: false,
  });
  if (outcome === null) return null;
  const { sharing, pass } = outcome;
  const { refused } = outcome.acked
    ? { refused: undefined }
    : turnedDown(outcome, credential);
  // It carried nothing, so nothing failed.
  return { acked, sharing, refused, pass };
};

/** Tells a line cut into parts from any other, and from other cuts of it. */
const partsKey = (chunks: readonly TranscriptChunk[]): string =>
  createHash('sha256')
    .update(
      JSON.stringify(
        chunks.map(({ offset, participant, lines }) => [
          offset,
          participant,
          lines,
        ]),
      ),
    )
    .digest('hex');

/**
 * Sends the conversation in a log's new lines, unit by unit, stopping at the
 * first failure, at the deadline, or once it may no longer be sent: no chunk
 * starts past the deadline, each waits no longer than the time left, and one
 * cut off by it isn't counted as a failure. What isn't conversation is passed
 * over, and counts as acknowledged with what follows it. A line cut into
 * parts goes on where the last send of it stopped.
 *
 * @param job - The log and how to send it.
 * @param state - The session's state, the log's path recorded.
 * @param first - What it is sent with.
 * @returns What was acknowledged, and any failure; `null` when there was
 *   nothing to send.
 */
const sendTail = async (
  job: ShipJob,
  state: StateFile,
  first: Credential,
): Promise<ShipResult | null> => {
  const entry = mainLog(state);
  if (entry === undefined) return null;
  const until = Date.now() + Math.min(REPLY_WAIT_MS, timeLeft(job.deadline));
  const lines = await readTailWith(entry.path, entry.acked, job.reply, until);
  if (lines === null || lines.length === 0) return null;
  const units = planChunks(
    saidIn(lines, await job.others(state), state.sending?.since),
    baseOf(job, state, first),
  );
  if (job.final === true && units.length > 0) {
    const last = units[units.length - 1].chunks;
    last[last.length - 1] = { ...last[last.length - 1], final: true };
  }
  let credential = first;
  let acked = entry.acked;
  let renewed: Pick<ShipResult, 'pass'> = {};
  let part: ShipResult['part'];
  const sent = (): ShipResult | null =>
    acked === entry.acked && part === undefined
      ? null
      : { acked, ...renewed, part };
  for (const [i, unit] of units.entries()) {
    // The person may have said no since: during a wait, or an earlier batch.
    if (
      (i > 0 || job.reply !== undefined) &&
      (await job.permit(state))?.kind !== 'send'
    )
      return sent();
    const key = partsKey(unit.chunks);
    const earlier = state.sending?.part;
    const from = earlier?.key === key ? earlier.sent : 0;
    for (const [k, chunk] of unit.chunks.entries()) {
      if (k < from) continue;
      const outcome = await sendOne(job, credential, chunk);
      if (outcome === null) return sent();
      if (outcome.pass !== undefined) {
        renewed = { pass: outcome.pass };
        credential = { via: 'pass', pass: outcome.pass.pass };
      }
      if (!outcome.acked)
        return { acked, ...renewed, part, ...turnedDown(outcome, credential) };
      part = { key, sent: k + 1 };
    }
    part = undefined;
    acked = unit.endOffset;
  }
  acked = lines[lines.length - 1].end;
  return sent();
};

/**
 * Ships a session's log, if it may be sent.
 *
 * @param job - The log and how to send it.
 * @returns What it did, or `null`: the deadline has passed, the session may
 *   not send, its state couldn't be locked, or there was nothing to send.
 */
export const shipLog = async (job: ShipJob): Promise<ShipResult | null> => {
  // Past the deadline, not even the state or the log is read.
  const left = timeLeft(job.deadline);
  if (left <= 0) return null;
  const before = await updateState(
    job.paths,
    job.session,
    (state) => withLogPath(state, job.path),
    job.now(),
    // No longer than the deadline allows: the lock may be busy.
    { waitMs: Math.min(LOCK_WAIT_MS, left) },
  );
  if (before === null) return null;
  const permit = await job.permit(before.state);
  // Another hook may have paused the session meanwhile, and had it go on.
  const state = (await readState(job.paths.file)) ?? before.state;
  if (permit?.kind === 'send' && state.sending?.paused === true) return null;
  if (permit === null || (permit.kind === 'look' && job.looks !== true))
    return null;
  const result =
    permit.kind === 'noKey'
      ? { acked: mainLog(state)?.acked ?? 0, failure: 'noKey' }
      : permit.kind === 'look'
        ? await look(job, state, permit.credential)
        : await sendTail(job, state, permit.credential);
  if (result === null) return null;
  const { failure, ...rest } = result;
  const counted = job.countFailure === false ? rest : { ...rest, failure };
  await updateState(
    job.paths,
    job.session,
    (now) => withShipResult(now, counted, job.now()),
    job.now(),
  );
  return result;
};
