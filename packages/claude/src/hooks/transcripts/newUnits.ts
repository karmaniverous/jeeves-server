/**
 * What a session's log holds that is still to be sent (Claude plugin spec §4.7; server spec 3.23, Designs 16 and 19): only the conversation, as it stands or cut into chunks. Reads the log.
 *
 * @packageDocumentation
 */

import type { StateFile } from '../../contracts/stateFile.js';
import { type ChunkBase, type ChunkUnit, planChunks } from './chunks.js';
import { type LogLine, readLogTail } from './logTail.js';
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

/** The conversation in a log's new lines. */
export interface NewSaid {
  lines: LogLine[];
  /** Where the lines read end, those that are no conversation included. */
  end: number;
}

/**
 * The conversation in a log's new lines, as it stands there.
 *
 * @param job - Who sends it.
 * @param state - The session's state, the log's path recorded.
 * @returns The lines, or `null` when the log holds nothing new.
 */
export const newSaid = async (
  job: Pick<LogOwner, 'others'>,
  state: StateFile,
): Promise<NewSaid | null> => {
  const entry = mainLog(state);
  if (entry === undefined) return null;
  const lines = await readLogTail(entry.path, entry.acked);
  if (lines === null || lines.length === 0) return null;
  return {
    lines: saidIn(lines, await job.others(state), state.sending?.since),
    end: lines[lines.length - 1].end,
  };
};

/**
 * The conversation in a log's new lines, cut into chunks.
 *
 * @param job - Who sends it.
 * @param state - The session's state, the log's path recorded.
 * @param via - With what.
 * @returns The chunks, or `null` when the log holds nothing new.
 */
export const newUnits = async (
  job: LogOwner,
  state: StateFile,
  via: Credential['via'],
): Promise<NewUnits | null> => {
  const said = await newSaid(job, state);
  return said === null
    ? null
    : {
        units: planChunks(said.lines, baseOf(job, state, via)),
        end: said.end,
      };
};
