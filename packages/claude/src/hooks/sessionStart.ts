/**
 * What `SessionStart` does with the state (Claude plugin spec §4.13): the first copy of the plugin to start a session claims it and does the once-per-session work; compaction and resume re-add only the grounding note. Pure.
 *
 * @packageDocumentation
 */

import type { StateFile } from '../contracts/stateFile.js';

/** The `SessionStart` sources that continue a session already started. */
const CONTINUING = new Set(['compact', 'resume']);

/** What a `SessionStart` hook does. */
export interface SessionStartPlan {
  /** Add the grounding note and the thread id. */
  ground: boolean;
  /** Do the once-per-session work (notices, catch-up). */
  once: boolean;
  /** The state to write, or `null` to leave it as it is. */
  state: StateFile | null;
}

/**
 * Plans a `SessionStart`.
 *
 * @param state - The session's state, created by this hook if it had none.
 * @param source - The hook input's `source`.
 * @param version - This copy of the plugin's version.
 * @param now - The time, ISO.
 * @returns The plan: on `compact` or `resume`, the grounding note only;
 *   otherwise everything, by the copy that claims the session, and nothing
 *   by a copy that finds it claimed.
 */
export const planSessionStart = (
  state: StateFile,
  source: string | undefined,
  version: string,
  now: string,
): SessionStartPlan => {
  if (source !== undefined && CONTINUING.has(source))
    return { ground: true, once: false, state: null };
  if (state.claims.sessionStart !== undefined)
    return { ground: false, once: false, state: null };
  return {
    ground: true,
    once: true,
    state: {
      ...state,
      claims: { ...state.claims, sessionStart: { version, at: now } },
    },
  };
};
