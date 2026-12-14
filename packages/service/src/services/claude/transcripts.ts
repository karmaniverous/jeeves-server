/**
 * An insider's Claude transcripts, for the dashboard (spec 3.20 Design 6; Decisions 172, 180): their folder under `claude.transcriptRoot`, and when their newest `claude-transcript` event ran, read from the event log's matched entries (which carry the insider, never the body). Reads the event log.
 *
 * @packageDocumentation
 */

import type { ServerResponse } from '@karmaniverous/jeeves-server-core';

import type { EventLogEntry } from '../../config/types.js';
import { getRecentEvents, type LogEntry } from '../eventLog.js';

/** The drain's transcript route (Claude plugin spec §4.8). */
export const TRANSCRIPT_ROUTE = 'claude-transcript';

/**
 * An insider's transcript facts: `folder` is `<transcriptRoot>/<insider>/`
 * (null without a root); `lastAt` and `lastFailed` describe their newest
 * transcript run.
 */
export type TranscriptFacts = ServerResponse<'claudeDashboard'>['transcripts'];

/** A webhook or command entry, not an operation entry. */
const isRun = (entry: LogEntry): entry is EventLogEntry => 'matched' in entry;

/**
 * An insider's transcript folder and their newest transcript run.
 *
 * @param insider - The insider's email.
 * @param transcriptRoot - `claude.transcriptRoot`, if set.
 * @returns Their transcript facts.
 */
export function transcriptFacts(
  insider: string,
  transcriptRoot: string | undefined,
): TranscriptFacts {
  const folder = transcriptRoot
    ? `${transcriptRoot.replace(/\/+$/, '')}/${insider}/`
    : null;
  // Newest first.
  const last = getRecentEvents(Number.POSITIVE_INFINITY)
    .filter(isRun)
    .find(
      (entry) =>
        entry.matched &&
        entry.event === TRANSCRIPT_ROUTE &&
        entry.insider === insider,
    );
  if (!last) return { folder, lastAt: null, lastFailed: false };
  return {
    folder,
    lastAt: last.ts,
    lastFailed:
      last.failed === true ||
      last.timedOut === true ||
      (last.exitCode !== undefined && last.exitCode !== 0),
  };
}
