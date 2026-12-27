/**
 * The log the plugin writes itself for a claude.ai project's session, where Claude Code keeps none (server spec 3.23, Design 16): `<session_id>.project.jsonl` beside the session's state, readable by its user alone. Each message a hook sees becomes one row. Reads the state file; writes the log.
 *
 * @packageDocumentation
 */

import { appendFile } from 'node:fs/promises';

import type { HookContext } from '../context.js';
import { otherInstances } from '../sharing/file.js';
import { CARD_TOOL } from '../sharing/guards.js';
import { inClaudeProject } from '../sharing/place.js';
import { allowedIn } from '../sharing/session.js';
import type { StatePaths } from '../state/paths.js';
import { updateState } from '../state/store.js';
import { rowOf } from './projectRows.js';
import { namesOther } from './said.js';
import { withLogPath } from './shipState.js';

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
 * Writes down what the hook sees of a claude.ai project's conversation: what
 * comes in, and what Claude posts. Nothing while sharing is off, nothing where
 * Claude Code keeps a log, and not the question about saving the conversation,
 * which names the other instances.
 *
 * @param context - The hook's context.
 */
export const noteSaid = async (context: HookContext): Promise<void> => {
  const { env, input, paths, session } = context;
  if (!inClaudeProject(env) || (input.transcript_path ?? '') !== '') return;
  const row = rowOf(input, context.now());
  if (
    row === null ||
    (CARD_TOOL.test(input.tool_name ?? '') &&
      namesOther(JSON.stringify(row), await otherInstances(context)))
  )
    return;
  const log = ownLogOf(paths);
  const update = await updateState(
    paths,
    session,
    (state) =>
      allowedIn(context, state.cwd) && state.sending?.paused !== true
        ? withLogPath(state, log)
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
