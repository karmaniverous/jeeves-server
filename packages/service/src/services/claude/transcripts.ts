/**
 * An insider's Claude transcripts, for the dashboard (spec 3.20 Design 6; Decisions 172, 180): their folder under `claude.transcriptRoot`, and when their newest `claude-transcript` event ran, from the event log's index of matched runs (which carry the insider, never the body). Reads the event log.
 *
 * @packageDocumentation
 */

import type { DRAIN_ROUTES } from '@karmaniverous/jeeves-server-claude/contracts';
import type { ServerResponse } from '@karmaniverous/jeeves-server-core';

import { newestInsiderRun } from '../eventLog.js';

/**
 * The drain's transcript route (Claude plugin spec §4.8), tied by type to the
 * plugin's contracts without importing the optional package at run time.
 */
const TRANSCRIPT_ROUTE: (typeof DRAIN_ROUTES)['transcript'] =
  'claude-transcript';

/**
 * An insider's transcript facts: `folder` is `<transcriptRoot>/<insider>/`
 * (null without a root); `lastAt` and `lastFailed` describe their newest
 * transcript run.
 */
export type TranscriptFacts = ServerResponse<'claudeDashboard'>['transcripts'];

/**
 * The insider's transcript folder and newest transcript run. A run counts as
 * failed only once its retries are spent (`failed`, Decision 175): an earlier
 * attempt that failed is still to be retried.
 *
 * @param insider - The insider's email.
 * @param transcriptRoot - `claude.transcriptRoot`, if set.
 * @returns Their facts.
 */
export function transcriptFacts(
  insider: string,
  transcriptRoot: string | undefined,
): TranscriptFacts {
  const folder = transcriptRoot
    ? `${transcriptRoot.replace(/\/+$/, '')}/${insider}/`
    : null;
  const last = newestInsiderRun(TRANSCRIPT_ROUTE, insider);
  return {
    folder,
    lastAt: last?.ts ?? null,
    lastFailed: last?.failed === true,
  };
}
