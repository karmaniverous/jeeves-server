/**
 * Ships what one log holds past its acknowledged offset (Claude plugin spec §4.7, §4.13): records the log's path under the lock, reads and sends without it, then locks again to move `acked` forward (never back) or count a failure. Reads and writes the state file and the log; sends requests.
 *
 * @packageDocumentation
 */

import type { StateFile } from '../../contracts/stateFile.js';
import { LOCK_WAIT_MS } from '../state/lock.js';
import type { StatePaths } from '../state/paths.js';
import { countFailure, type NewSession, updateState } from '../state/store.js';
import { type ChunkBase, planChunks } from './chunks.js';
import { readLogTail } from './logTail.js';
import { SEND_TIMEOUT_MS, sendChunk, type SendTarget } from './send.js';

/** One log's entry in the state. */
type LogEntry = StateFile['logs'][string];

/** The key of the session's own log in the state's `logs`. */
export const MAIN_LOG = 'main';

/** What a chunk carries that doesn't come from the state. */
export type ChunkSender = Pick<ChunkBase, 'participant' | 'keyVia' | 'client'>;

/** One log to ship. */
export interface ShipJob {
  paths: StatePaths;
  /** What a hook that creates the state file records. */
  session: NewSession;
  /** `main`, or the subagent's id. */
  log: string;
  /** The log's path as the hook input gives it; the recorded one if absent. */
  path?: string;
  sender: ChunkSender;
  target: SendTarget;
  /** Locally, sharing is on but no `mcp_key` is set: count it, send nothing. */
  missingKey: boolean;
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
}

/** What a ship did: how far the log is acknowledged, and any failure. */
export interface ShipResult {
  acked: number;
  failure?: number | string;
}

/**
 * A log's entry in the state.
 *
 * @param state - The state.
 * @param log - The log's key.
 * @returns The entry, if the log is known.
 */
const logEntry = (state: StateFile, log: string): LogEntry | undefined =>
  Object.hasOwn(state.logs, log) ? state.logs[log] : undefined;

/**
 * The state with a log's path recorded.
 *
 * @param state - The state.
 * @param log - The log's key.
 * @param path - Its path, if the hook input gave one.
 * @returns The new state, or `null` when nothing changes.
 */
export const withLogPath = (
  state: StateFile,
  log: string,
  path: string | undefined,
): StateFile | null => {
  const entry = logEntry(state, log);
  if (path === undefined || path === '' || entry?.path === path) return null;
  return {
    ...state,
    logs: { ...state.logs, [log]: { path, acked: entry?.acked ?? 0 } },
  };
};

/**
 * The state after a ship: `acked` moved forward only, and a failure counted.
 *
 * @param state - The state.
 * @param log - The log's key.
 * @param result - What the ship did.
 * @param now - The time, ISO.
 * @returns The new state.
 */
export const withShipResult = (
  state: StateFile,
  log: string,
  result: ShipResult,
  now: string,
): StateFile => {
  const entry = logEntry(state, log);
  const moved =
    entry === undefined || result.acked <= entry.acked
      ? state
      : {
          ...state,
          logs: { ...state.logs, [log]: { ...entry, acked: result.acked } },
        };
  return result.failure === undefined
    ? moved
    : countFailure(moved, result.failure, now);
};

/**
 * Milliseconds left before a deadline.
 *
 * @param deadline - The deadline, if any (milliseconds since the epoch).
 * @returns The time left; `Infinity` without a deadline.
 */
export const timeLeft = (deadline: number | undefined): number =>
  deadline === undefined ? Infinity : deadline - Date.now();

/**
 * Sends a log's new lines, unit by unit, stopping at the first failure or at
 * the deadline: no chunk starts past it, each waits no longer than the time
 * left, and one cut off by it isn't counted as a failure.
 *
 * @param job - The log and how to send it.
 * @param state - The session's state, the log's path recorded.
 * @returns What was acknowledged, and any failure; `null` when there was
 *   nothing to send.
 */
const sendTail = async (
  job: ShipJob,
  state: StateFile,
): Promise<ShipResult | null> => {
  const entry = logEntry(state, job.log);
  if (entry === undefined) return null;
  if (job.missingKey) return { acked: entry.acked, failure: 'noKey' };
  const lines = await readLogTail(entry.path, entry.acked);
  if (lines === null || lines.length === 0) return null;
  const units = planChunks(lines, {
    type: 'jeeves.claude.transcript',
    v: 1,
    sessionId: state.sessionId,
    agentId: job.log === MAIN_LOG ? null : job.log,
    cwd: state.cwd,
    ...job.sender,
  });
  if (job.final === true) {
    const last = units[units.length - 1].chunks;
    last[last.length - 1] = { ...last[last.length - 1], final: true };
  }
  let acked = entry.acked;
  const sent = (): ShipResult | null =>
    acked === entry.acked ? null : { acked };
  for (const unit of units) {
    for (const chunk of unit.chunks) {
      const left = timeLeft(job.deadline);
      if (left <= 0) return sent();
      const ownTimeout = job.target.timeoutMs ?? SEND_TIMEOUT_MS;
      const outcome = await sendChunk(
        { ...job.target, timeoutMs: Math.min(ownTimeout, left) },
        chunk,
      );
      if (outcome.acked) continue;
      // Cut off by the deadline, not the instance: not a failure. A timeout
      // set by the deadline counts even when it fires a moment before
      // `Date.now()` reaches it (timers and the wall clock aren't in step).
      if (
        outcome.status === 'network' &&
        (timeLeft(job.deadline) <= 0 ||
          (outcome.timedOut === true && left <= ownTimeout))
      )
        return sent();
      return { acked, failure: outcome.status };
    }
    acked = unit.endOffset;
  }
  return sent();
};

/**
 * Ships one log of a session that shares.
 *
 * @param job - The log and how to send it.
 * @returns What it did, or `null`: the deadline has passed, the session
 *   doesn't share, its state couldn't be locked, or there was nothing to
 *   send.
 */
export const shipLog = async (job: ShipJob): Promise<ShipResult | null> => {
  // Past the deadline, not even the state or the log is read.
  const left = timeLeft(job.deadline);
  if (left <= 0) return null;
  const before = await updateState(
    job.paths,
    job.session,
    (state) => (state.share ? withLogPath(state, job.log, job.path) : null),
    job.now(),
    // No longer than the deadline allows: the lock may be busy.
    { waitMs: Math.min(LOCK_WAIT_MS, left) },
  );
  if (before === null || !before.state.share) return null;
  const result = await sendTail(job, before.state);
  if (result === null) return null;
  const counted = job.countFailure === false ? { acked: result.acked } : result;
  await updateState(
    job.paths,
    job.session,
    (state) => withShipResult(state, job.log, counted, job.now()),
    job.now(),
  );
  return result;
};
