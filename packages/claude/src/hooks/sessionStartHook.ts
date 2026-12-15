/**
 * The `SessionStart` hook: creates the session's state, recording its working directory and gate, and claims the session for this copy of the plugin (Claude plugin spec §4.13). Reads and writes the state file.
 *
 * @packageDocumentation
 */

import type { HookHandler } from './context.js';
import { planSessionStart } from './sessionStart.js';
import { updateState } from './state/store.js';

/**
 * Creates and claims the session's state.
 *
 * @param context - The hook's context.
 * @returns No output yet.
 */
export const sessionStartHook: HookHandler = async (context) => {
  const now = context.now();
  await updateState(
    context.paths,
    context.session,
    (state) =>
      planSessionStart(state, context.input.source, context.version, now).state,
    now,
  );
  return null;
};
