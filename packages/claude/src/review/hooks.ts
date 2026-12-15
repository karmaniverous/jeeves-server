/**
 * The PR review hooks (Claude plugin spec Decisions 72, 73): `PostToolUse` records a run of the review skill and reminds Claude to run it on a pull request it opened; `UserPromptExpansion` records a typed `/<skill>`; `PreToolUse` records a push before it runs and refuses marking a pull request ready without a run since the last push; `SessionStart` sweeps old state. Reads and writes the session's state file.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import {
  contextOutput,
  decisionOutput,
  type HookOutput,
} from '../hooks/output.js';
import type { StatePaths } from '../hooks/state/paths.js';
import { openedPullRequest, toolActions } from './actions.js';
import { isReviewSkill } from './settings.js';
import {
  claimReminder,
  recordPush,
  recordReview,
  reviewCounts,
  type ReviewState,
} from './state.js';
import {
  readReviewState,
  sweepReviewStates,
  updateReviewState,
} from './store.js';
import { readyDeniedText, reminderText } from './text.js';

/** The hook input fields these hooks read; others pass through. */
export const reviewInputSchema = z.looseObject({
  session_id: z.string().regex(/^[\w-]{1,128}$/),
  hook_event_name: z.string().min(1),
  tool_name: z.string().optional(),
  tool_input: z.unknown().optional(),
  tool_response: z.unknown().optional(),
  /** `UserPromptExpansion`: the typed command, `plugin:name` or `name`. */
  command_name: z.string().optional(),
});

/** The hook input. */
export type ReviewInput = z.infer<typeof reviewInputSchema>;

/** What a PR review hook works from. */
export interface ReviewContext {
  input: ReviewInput;
  /** The enforced skill. */
  skill: string;
  /** The session's state files. */
  paths: StatePaths;
  /** The time now. */
  now: () => Date;
}

/** A PR review hook. */
export type ReviewHook = (context: ReviewContext) => Promise<HookOutput | null>;

/**
 * Applies a change to the session's state.
 *
 * @param context - The hook's context.
 * @param change - The change; `null` leaves the state.
 * @returns The changed state, or `null`.
 */
const update = (
  context: ReviewContext,
  change: (state: ReviewState) => ReviewState | null,
): Promise<ReviewState | null> =>
  updateReviewState(
    context.paths,
    context.input.session_id,
    change,
    context.now().toISOString(),
  );

/**
 * After a tool call: a run of the skill is recorded; a call that opened a
 * pull request brings the reminder, once per pull request.
 *
 * @param context - The hook's context.
 * @returns The reminder, or nothing.
 */
export const postToolUse: ReviewHook = async (context) => {
  const { input, skill } = context;
  const tool = input.tool_name ?? '';
  if (tool === 'Skill') {
    const name = z
      .looseObject({ skill: z.string() })
      .safeParse(input.tool_input).data?.skill;
    if (name !== undefined && isReviewSkill(name, skill))
      await update(context, recordReview);
    return null;
  }
  const actions = toolActions(tool, input.tool_input);
  if (!actions.creates) return null;
  const url = openedPullRequest(input.tool_response);
  if (url === null) return null;
  const claimed = await update(context, (state) => claimReminder(state, url));
  if (claimed === null) return null;
  return contextOutput(
    'PostToolUse',
    reminderText(skill, url, actions.createsReady),
  );
};

/**
 * A typed `/<skill>`, which reaches no tool hook, is recorded as a run.
 *
 * @param context - The hook's context.
 * @returns Nothing.
 */
export const userPromptExpansion: ReviewHook = async (context) => {
  const name = context.input.command_name;
  if (name !== undefined && isReviewSkill(name, context.skill))
    await update(context, recordReview);
  return null;
};

/**
 * Before a tool call: a push is recorded before it runs, so a push in a
 * call that then fails still counts; marking a pull request ready is refused
 * unless the skill ran since the last push, and always when the same call
 * also pushes.
 *
 * @param context - The hook's context.
 * @returns A denial, or nothing.
 */
export const preToolUse: ReviewHook = async (context) => {
  const { input, skill } = context;
  const actions = toolActions(input.tool_name ?? '', input.tool_input);
  if (actions.pushes) await update(context, recordPush);
  if (!actions.marksReady) return null;
  if (
    !actions.pushes &&
    reviewCounts(await readReviewState(context.paths.file))
  )
    return null;
  return decisionOutput('deny', readyDeniedText(skill));
};

/**
 * At session start: state files untouched for 30 days are removed.
 *
 * @param context - The hook's context.
 * @returns Nothing.
 */
export const sessionStart: ReviewHook = async (context) => {
  await sweepReviewStates(context.paths.folder, context.now().getTime());
  return null;
};
