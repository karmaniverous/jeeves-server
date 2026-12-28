/**
 * The log the plugin writes itself for a claude.ai project's session, where Claude Code keeps none (server spec 3.23, Design 16): `<session_id>.project.jsonl` beside the session's state, readable by its user alone. Each message a hook sees becomes one row. Reads the state file; writes the log.
 *
 * @packageDocumentation
 */

import { access, appendFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { StateFile } from '../../contracts/stateFile.js';
import type { HookContext } from '../context.js';
import { otherInstances } from '../sharing/file.js';
import { CARD_TOOL } from '../sharing/guards.js';
import { attended, inClaudeProject } from '../sharing/place.js';
import { allowedIn } from '../sharing/session.js';
import type { StatePaths } from '../state/paths.js';
import { updateState } from '../state/store.js';
import { rowOf } from './projectRows.js';
import { namesOther } from './said.js';
import { MAIN_LOG, withLogPath } from './shipState.js';

/** Such a log's name. */
export const OWN_LOG = /^[\w-]{1,128}\.project\.jsonl$/;

/**
 * Where a session's own log lies.
 *
 * @param paths - The session's files.
 * @returns The path.
 */
export const ownLogOf = ({ file }: StatePaths): string =>
  file.replace(/\.json$/, '.project.jsonl');

/**
 * Where what goes through the connector waits (`outbox.ts`). The hooks in
 * `hooks.json` name the folder too, which is why it is always the same.
 */
export const OUTBOX = '/tmp/jeeves-outbox';

/**
 * A session's folder there.
 *
 * @param context - The hook's context.
 * @param sessionId - The session.
 * @returns The path.
 */
export const outboxOf = (
  { instance, outbox }: HookContext,
  sessionId: string,
): string => join(outbox, instance.plugin, sessionId);

/**
 * Whether the plugin keeps the session's log: in a claude.ai project, where
 * Claude Code may name a log but writes no messages to it. A `claude -p` run
 * started from such a session has a log of its own; Claude Code marks it as
 * unwatched, by the `CLAUDE_CODE_CHILD_SESSION` a session's commands carry.
 */
const keepsLog = ({ env, input }: HookContext): boolean =>
  inClaudeProject(env) &&
  ((input.transcript_path ?? '') === '' || attended(env) !== 'no');

/**
 * The log to send of the hook's session.
 *
 * @param context - The hook's context.
 * @returns The path; the plugin's own, or the one Claude Code names.
 */
export const logPathOf = (context: HookContext): string | undefined =>
  keepsLog(context) ? ownLogOf(context.paths) : context.input.transcript_path;

/** The state with the log there; a new file from its start, whatever is noted of the one before. */
const withOwnLog = (
  state: StateFile,
  path: string,
  isNew: boolean,
): StateFile | null =>
  isNew
    ? {
        ...state,
        logs: { ...state.logs, [MAIN_LOG]: { path, acked: 0 } },
        sending: { ...state.sending, outbox: undefined },
      }
    : withLogPath(state, path);

/**
 * Writes down what the hook sees of a claude.ai project's conversation: what
 * comes in, and what Claude posts. Nothing while sharing is off, nothing where
 * Claude Code keeps a log, and not the question about saving the conversation,
 * which names the other instances.
 *
 * @param context - The hook's context.
 */
export const noteSaid = async (context: HookContext): Promise<void> => {
  const { input, paths, session } = context;
  if (!keepsLog(context)) return;
  const row = rowOf(input, context.now());
  if (
    row === null ||
    (CARD_TOOL.test(input.tool_name ?? '') &&
      namesOther(JSON.stringify(row), await otherInstances(context)))
  )
    return;
  const log = ownLogOf(paths);
  // Deleted since, by age or at an off: what was sent of it says nothing now.
  const isNew = await access(log).then(
    () => false,
    () => true,
  );
  const update = await updateState(
    paths,
    session,
    (state) =>
      allowedIn(context, state.cwd) && state.sending?.paused !== true
        ? withOwnLog(state, log, isNew)
        : null,
    context.now(),
  );
  if (
    update === null ||
    update.state.sending?.paused === true ||
    !allowedIn(context, update.state.cwd)
  )
    return;
  await appendFile(log, `${JSON.stringify(row)}\n`, { mode: 0o600 });
};
