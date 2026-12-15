/**
 * Runs one PR review hook by its event name (Claude plugin spec Decision 72), failing open: off when the setting is empty, and silent on unreadable input, an old Node, or any error. Reads the environment it is given.
 *
 * @packageDocumentation
 */

import { SKILLS_PLUGIN } from '../contracts/common.js';
import { parseJson } from '../hooks/json.js';
import { meetsMinimum } from '../hooks/nodeVersion.js';
import type { HookOutput } from '../hooks/output.js';
import type { HookEnv } from '../hooks/settings.js';
import { stateFolder, statePaths } from '../hooks/state/paths.js';
import {
  postToolUse,
  preToolUse,
  type ReviewHook,
  reviewInputSchema,
  sessionStart,
  userPromptExpansion,
} from './hooks.js';
import { reviewSkill } from './settings.js';

/** The hooks, by the event argument `hooks.json` passes. */
export const REVIEW_HOOKS: Readonly<Record<string, ReviewHook>> = {
  'session-start': sessionStart,
  'pre-tool-use': preToolUse,
  'post-tool-use': postToolUse,
  'user-prompt-expansion': userPromptExpansion,
};

/** Where and when a PR review hook runs. */
export interface ReviewRun {
  /** What the hook read on stdin. */
  stdin: string;
  env: HookEnv;
  /** The user's home folder; defaults to the real one. */
  home?: string;
  /** The clock; defaults to the real one. */
  now?: () => Date;
  /** The Node running the hook; defaults to `process.version`. */
  nodeVersion?: string;
}

/**
 * Runs a hook.
 *
 * @param event - The event argument (`pre-tool-use`, …).
 * @param run - Its stdin, environment, home and clock.
 * @returns Its output, or `null`: none, the hooks off, an unknown event, an
 *   old Node, input it can't read, or a failure.
 */
export const runReviewHook = async (
  event: string | undefined,
  run: ReviewRun,
): Promise<HookOutput | null> => {
  const hook =
    event !== undefined && Object.hasOwn(REVIEW_HOOKS, event)
      ? REVIEW_HOOKS[event]
      : null;
  const skill = reviewSkill(run.env);
  if (
    hook === null ||
    skill === null ||
    !meetsMinimum(run.nodeVersion ?? process.version)
  )
    return null;
  const input = reviewInputSchema.safeParse(parseJson(run.stdin));
  if (!input.success) return null;
  try {
    return await hook({
      input: input.data,
      skill,
      paths: statePaths(
        stateFolder(run.env, SKILLS_PLUGIN, run.home),
        input.data.session_id,
      ),
      now: run.now ?? (() => new Date()),
    });
  } catch {
    return null;
  }
};
