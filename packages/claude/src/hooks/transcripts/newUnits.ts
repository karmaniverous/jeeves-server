/**
 * What a session's log holds that is still to be sent, cut into chunks (Claude plugin spec §4.7; server spec 3.23, Designs 16 and 18): only the conversation. Reads the log.
 *
 * @packageDocumentation
 */

import type { StateFile } from '../../contracts/stateFile.js';
import { type ChunkBase, type ChunkUnit, planChunks } from './chunks.js';
import { readLogTail } from './logTail.js';
import type { Credential } from './permit.js';
import { saidIn } from './said.js';
import type { ShipJob } from './ship.js';
import { mainLog } from './shipState.js';

/** The log's new lines, as chunks. */
export interface NewUnits {
  units: ChunkUnit[];
  /** Where the lines read end, those that are no conversation included. */
  end: number;
}

/** What says whose log it is, and who sends it. */
export type LogOwner = Pick<ShipJob, 'participant' | 'client' | 'others'>;

/**
 * What a chunk carries whatever it holds.
 *
 * @param job - Who sends it.
 * @param state - The session's state.
 * @param via - With what.
 * @returns A chunk's fields.
 */
export const baseOf = (
  job: LogOwner,
  state: StateFile,
  via: Credential['via'],
): ChunkBase => ({
  type: 'jeeves.claude.transcript',
  v: 1,
  sessionId: state.sessionId,
  agentId: null,
  cwd: state.cwd,
  // With a pass the instance knows whose session it is.
  participant: via === 'pass' ? null : job.participant,
  keyVia: via,
  client: job.client,
});

/**
 * The conversation in a log's new lines.
 *
 * @param job - Who sends it.
 * @param state - The session's state, the log's path recorded.
 * @param via - With what.
 * @param cut - The bytes a chunk stays below, if not the usual; and where to
 *   begin, if not at what isn't acknowledged.
 * @returns The chunks, or `null` when the log holds nothing new.
 */
export const newUnits = async (
  job: LogOwner,
  state: StateFile,
  via: Credential['via'],
  cut: { limit?: number; from?: number } = {},
): Promise<NewUnits | null> => {
  const entry = mainLog(state);
  if (entry === undefined) return null;
  const lines = await readLogTail(entry.path, cut.from ?? entry.acked);
  if (lines === null || lines.length === 0) return null;
  const said = saidIn(lines, await job.others(state), state.sending?.since);
  return {
    units: planChunks(said, baseOf(job, state, via), cut.limit),
    end: lines[lines.length - 1].end,
  };
};
