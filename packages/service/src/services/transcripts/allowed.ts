/**
 * Who may have Claude transcripts kept here at all (server spec 3.23, Designs 4 and 14): an insider the rules on `/event` let send, on an instance with the drain's transcript route. Pure.
 *
 * @packageDocumentation
 */

import type { DRAIN_ROUTES } from '@karmaniverous/jeeves-server-claude/contracts';

import { maySendEvents } from '../../auth/eventScope.js';
import type { RuntimeConfig } from '../../config/types.js';

/**
 * The drain's transcript route (Claude plugin spec §4.8), tied by type to the
 * plugin's contracts without importing the optional package at run time.
 */
export const TRANSCRIPT_ROUTE: (typeof DRAIN_ROUTES)['transcript'] =
  'claude-transcript';

/**
 * Whether an insider's transcripts could be kept.
 *
 * @param config - Runtime config.
 * @param insider - The insider's email.
 * @returns False when they may not send, or nothing here files transcripts.
 */
export const mayKeepTranscripts = (
  config: Pick<RuntimeConfig, 'events' | 'resolvedInsiders'>,
  insider: string,
): boolean => {
  const route = config.events[TRANSCRIPT_ROUTE] as
    RuntimeConfig['events'][string] | undefined;
  return route?.insiders === true && maySendEvents(config, insider);
};
