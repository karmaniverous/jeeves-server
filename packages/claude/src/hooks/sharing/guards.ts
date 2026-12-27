/**
 * What the `PreToolUse` hook does about saving the conversation (server spec 3.23, Designs 6, 14 and 16): lets Claude ask its own instance without a permission prompt, notes a card that puts the question, and holds a new session back once when it lacks the line that names its parent. Reads and writes the shared file.
 *
 * @packageDocumentation
 */

import type { SessionSharing } from '../../contracts/sessionSharing.js';
import type { HookContext, HookHandler } from '../context.js';
import { decisionOutput } from '../output.js';
import { fill } from '../text.js';
import { isOwnTool } from '../toolNames.js';
import { isSharingCall } from './answer.js';
import { decide } from './decide.js';
import { changeSharing, readSharing } from './file.js';

/** The tools that put a card with choices to the person. */
export const CARD_TOOL =
  /^AskUserQuestion$|__(?:ask_decision|request_decision)$/;

/** The tools known to start a session. For any other, Claude is told what to write. */
const START_TOOL = /__(?:start_thread|create_trigger)$/;

/** Whether a call's input mentions a text. */
const mentions = ({ input }: HookContext, text: string): boolean =>
  JSON.stringify(input.tool_input ?? '').includes(
    JSON.stringify(text).slice(1, -1),
  );

/**
 * Whether a session started from this one needs the line that names it: this
 * one has a setting that isn't its project's, which the child finds by itself,
 * or it isn't settled yet.
 *
 * @param file - The shared file.
 * @returns Whether it does.
 */
const passesOn = (file: SessionSharing): boolean =>
  Object.values(file.instances).some(
    ({ answer }) => answer?.level === 'session' || answer?.level === 'parent',
  ) || ['incomplete', 'ask', 'wait'].includes(decide(file).kind);

/**
 * Looks at a tool call before it is made.
 *
 * @param context - The hook's context.
 * @returns A decision, or nothing.
 */
export const sharingGuard: HookHandler = async (context) => {
  const { input, instance } = context;
  const tool = input.tool_name ?? '';
  if (isSharingCall(input))
    return isOwnTool(tool, instance.plugin) ? decisionOutput('allow') : null;
  const [card, starts] = [CARD_TOOL.test(tool), START_TOOL.test(tool)];
  if (!card && !starts) return null;
  const file = await readSharing(context);
  if (file === null) return null;
  if (card) {
    const names = Object.values(file.instances).map(({ name }) => name);
    if (!file.asked && names.some((name) => mentions(context, name)))
      await changeSharing(context, (before) => ({ ...before, asked: true }));
    return null;
  }
  const session = input.session_id;
  if (mentions(context, `Jeeves parent session: ${session}`)) return null;
  const held = await changeSharing(context, (before) =>
    before.parentLine || !passesOn(before)
      ? null
      : { ...before, parentLine: true },
  );
  return held === null
    ? null
    : decisionOutput('deny', fill('sharingParentLine', { session }));
};
