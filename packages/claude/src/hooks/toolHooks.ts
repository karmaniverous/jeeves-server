/**
 * The tool hooks (Claude plugin spec §4.6): `PreToolUse` runs the guards, then, in the main conversation, what concerns saving the conversation and the search-first reminder; `PostToolUse` on the instance's tools marks a search and a tool seen under the plugin's own name, and notes what `server_sharing` and `server_transcript` answered. Reads the state file; writes it to count a reminder or mark a search.
 *
 * @packageDocumentation
 */

import { type HookHandler, nameContext, stateNameContext } from './context.js';
import { reminderText } from './grounding.js';
import { fetchGuard, pathGuard, researcherGuard } from './guards.js';
import { contextOutput, decisionOutput } from './output.js';
import { markSearched, reminderGroup, takeReminder } from './searchFirst.js';
import { sharingGuard } from './sharing/guards.js';
import { noteAnswer } from './sharing/hooks.js';
import { updateState } from './state/store.js';
import {
  endAnchored,
  isOwnTool,
  matchesTool,
  toolPrefixes,
} from './toolNames.js';
import { noteSent } from './transcripts/outbox.js';
import { noteSaid } from './transcripts/ownLog.js';

/**
 * Guards a tool call, or reminds Claude of the corpus after it.
 *
 * @param context - The hook's context.
 * @returns A decision, a reminder, or nothing.
 */
export const preToolUseHook: HookHandler = async (context) => {
  const { input, instance } = context;
  const names = await stateNameContext(context);
  const guarded =
    researcherGuard(input, instance, names) ??
    fetchGuard(input, instance, names) ??
    pathGuard(input, instance, names);
  if (guarded !== null) return decisionOutput(guarded.decision, guarded.reason);
  if (input.agent_id !== undefined || input.tool_name === undefined)
    return null;
  const sharing = await sharingGuard(context).catch(() => null);
  if (sharing !== null) return sharing;
  const group = reminderGroup(input, instance);
  if (group === null) return null;
  const now = context.now();
  const update = await updateState(
    context.paths,
    context.session,
    (state) => takeReminder(state, group),
    now,
  );
  if (update?.changed !== true) return null;
  return contextOutput(
    'PreToolUse',
    reminderText(
      instance,
      nameContext(context, update.state.ownNameSeen),
      input.tool_name,
    ),
  );
};

/** The instance's search tool. */
const SEARCH = endAnchored('server_search');

/**
 * Records a call of one of the instance's tools, or of a tool Claude speaks
 * through: a search marks the session
 * searched and answers the reminders given; a cloud session's tool under the
 * connector's own name sets `ownNameSeen`; an answer about saving the
 * conversation is noted, and what arrived of it where Claude sends it; and what Claude says in a claude.ai project goes into
 * the plugin's own log.
 *
 * @param context - The hook's context.
 * @returns What follows from an answer about saving the conversation, if
 *   anything.
 */
export const postToolUseHook: HookHandler = async (context) => {
  const tool = context.input.tool_name ?? '';
  const plugin = context.instance.plugin;
  const connectorName =
    context.settings.remote &&
    isOwnTool(tool, plugin) &&
    tool.startsWith(toolPrefixes(plugin).connector);
  const now = context.now();
  await updateState(
    context.paths,
    context.session,
    (state) => {
      const searched = matchesTool(
        tool,
        SEARCH,
        nameContext(context, state.ownNameSeen),
      );
      if (!searched && (!connectorName || state.ownNameSeen)) return null;
      const next = searched ? markSearched(state) : state;
      return connectorName ? { ...next, ownNameSeen: true } : next;
    },
    now,
  );
  await noteSaid(context).catch(() => undefined);
  await noteSent(context).catch(() => undefined);
  return noteAnswer(context);
};
