/**
 * The tool hooks (Claude plugin spec §4.6): `PreToolUse` runs the guards, then the search-first reminder in the main conversation; `PostToolUse` on the instance's tools marks a search and a tool seen under the plugin's own name. Reads the state file; writes it to count a reminder or mark a search.
 *
 * @packageDocumentation
 */

import { type HookContext, type HookHandler, nameContext } from './context.js';
import { reminderText } from './grounding.js';
import { fetchGuard, pathGuard, researcherGuard } from './guards.js';
import { contextOutput, decisionOutput } from './output.js';
import { markSearched, reminderGroup, takeReminder } from './searchFirst.js';
import { readState, updateState } from './state/store.js';
import {
  endAnchored,
  isOwnTool,
  matchesTool,
  toolPrefixes,
} from './toolNames.js';

/**
 * Whether the session has seen a tool under the plugin's own name, as the
 * state file says.
 *
 * @param context - The hook's context.
 * @returns Whether it has; `false` without a state file.
 */
const ownNameSeen = async (context: HookContext): Promise<boolean> =>
  (await readState(context.paths.file))?.ownNameSeen ?? false;

/**
 * Guards a tool call, or reminds Claude of the corpus after it.
 *
 * @param context - The hook's context.
 * @returns A decision, a reminder, or nothing.
 */
export const preToolUseHook: HookHandler = async (context) => {
  const { input, instance } = context;
  const names = nameContext(context, await ownNameSeen(context));
  const guarded =
    researcherGuard(input, instance, names) ??
    fetchGuard(input, instance, names) ??
    pathGuard(input, instance, names);
  if (guarded !== null) return decisionOutput(guarded.decision, guarded.reason);
  if (input.agent_id !== undefined || input.tool_name === undefined)
    return null;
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
 * Records a call of one of the instance's tools: a search marks the session
 * searched and answers the reminders given; a cloud session's tool under the
 * connector's own name sets `ownNameSeen`.
 *
 * @param context - The hook's context.
 * @returns Nothing.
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
  return null;
};
