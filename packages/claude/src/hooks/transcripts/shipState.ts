/**
 * What a session's state file says of its log, and how a ship changes it (Claude plugin spec §4.13; server spec 3.23, Design 16). Pure.
 *
 * @packageDocumentation
 */

import type { Pass } from '../../contracts/pass.js';
import type { SharingState } from '../../contracts/sharing.js';
import type { Sending, StateFile } from '../../contracts/stateFile.js';
import { countFailure } from '../state/store.js';

/** The key of the session's own log in the state's `logs`. */
export const MAIN_LOG = 'main';

/** What a ship did: how far the log is acknowledged, and any failure. */
export interface ShipResult {
  acked: number;
  /** The instance took a chunk. */
  arrived?: true;
  failure?: number | string;
  /** The pass to send with from now on. */
  pass?: Pass;
  /** The pass that was refused. */
  refused?: string;
  /** How far a line got that takes several chunks. */
  part?: Sending['part'];
  /** What the instance said of sharing, when it took nothing, or was asked. */
  sharing?: SharingState;
}

/**
 * The session's own log in its state.
 *
 * @param state - The state.
 * @returns The entry, if the log is known.
 */
export const mainLog = ({
  logs,
}: StateFile): StateFile['logs'][string] | undefined =>
  Object.hasOwn(logs, MAIN_LOG) ? logs[MAIN_LOG] : undefined;

/**
 * The state with the log's path recorded.
 *
 * @param state - The state.
 * @param path - The path, if the hook input gave one.
 * @returns The new state, or `null` when nothing changes.
 */
export const withLogPath = (
  state: StateFile,
  path: string | undefined,
): StateFile | null => {
  const entry = mainLog(state);
  if (path === undefined || path === '' || entry?.path === path) return null;
  return {
    ...state,
    logs: { ...state.logs, [MAIN_LOG]: { path, acked: entry?.acked ?? 0 } },
  };
};

/**
 * The state after a ship: `acked` moved forward only, a new pass kept, a
 * refused one ended, and a failure counted.
 *
 * @param state - The state.
 * @param result - What the ship did.
 * @param now - The time, ISO.
 * @returns The new state.
 */
export const withShipResult = (
  state: StateFile,
  result: ShipResult,
  now: string,
): StateFile => {
  const entry = mainLog(state);
  const moved =
    entry === undefined || result.acked <= entry.acked
      ? state
      : {
          ...state,
          logs: {
            ...state.logs,
            [MAIN_LOG]: { ...entry, acked: result.acked },
          },
          sending: state.sending && { ...state.sending, part: undefined },
        };
  const old = state.sending?.pass;
  const pass =
    result.pass ??
    // Not one that was traded meanwhile.
    (old !== undefined && old.pass === result.refused
      ? { ...old, expiresAt: now }
      : undefined);
  const { part } = result;
  const passed =
    pass === undefined && part === undefined
      ? moved
      : {
          ...moved,
          sending: {
            ...moved.sending,
            ...(pass && { pass }),
            ...(part && { part }),
          },
        };
  const counted =
    result.arrived === undefined
      ? passed
      : { ...passed, sending: { ...passed.sending, failing: undefined } };
  return result.failure === undefined
    ? counted
    : countFailure(counted, result.failure, now);
};
