/**
 * The transcript hooks (Claude plugin spec §4.7): `Stop` and `PreCompact` ship the session's log, `SubagentStop` a subagent's own log (Claude Code's internal agents, with an empty `agent_type`, skipped), and `SessionEnd` records the end and ships every log within its short budget, the last chunk marked `final`. They write no output. Read and write the state file and the logs; send requests.
 *
 * @packageDocumentation
 */

import type { HookContext, HookHandler } from '../context.js';
import type { HookEnv } from '../settings.js';
import { LOCK_WAIT_MS } from '../state/lock.js';
import { updateState } from '../state/store.js';
import { MAIN_LOG, type ShipJob, shipLog, timeLeft } from './ship.js';

/** `SessionEnd`'s budget when Claude Code's variable doesn't set one. */
export const SESSION_END_BUDGET_MS = 1500;

/** Kept back from `SessionEnd`'s budget, for the hook to start and stop. */
const SESSION_END_MARGIN_MS = 300;

/**
 * The job for one of this session's logs.
 *
 * @param context - The hook's context.
 * @param log - `main`, or the subagent's id.
 * @param path - The log's path from the hook input.
 * @returns The job.
 */
export const shipJob = (
  context: HookContext,
  log: string,
  path?: string,
): ShipJob => {
  const { remote, mcpKey } = context.settings;
  const email = context.env.CLAUDE_CODE_USER_EMAIL;
  return {
    paths: context.paths,
    session: context.session,
    log,
    path,
    sender: {
      participant: remote && email !== undefined && email !== '' ? email : null,
      keyVia: remote ? 'networkSecret' : 'local',
      client: { name: context.instance.plugin, version: context.version },
    },
    target: {
      publicUrl: context.instance.publicUrl,
      key: remote ? null : mcpKey,
      fetch: context.fetch,
    },
    missingKey: !remote && mcpKey === null,
    now: context.now,
  };
};

/**
 * `Stop` and `PreCompact`: ships the session's log.
 *
 * @param context - The hook's context.
 * @returns No output.
 */
export const stopHook: HookHandler = async (context) => {
  await shipLog(shipJob(context, MAIN_LOG, context.input.transcript_path));
  return null;
};

/**
 * `SubagentStop`: ships the subagent's own log, for agents the session
 * started.
 *
 * @param context - The hook's context.
 * @returns No output.
 */
export const subagentStopHook: HookHandler = async (context) => {
  const { agent_id: agentId, agent_type: agentType } = context.input;
  const path = context.input.agent_transcript_path;
  if (agentId === undefined || agentId === '' || (agentType ?? '') === '')
    return null;
  await shipLog(shipJob(context, agentId, path));
  return null;
};

/**
 * `SessionEnd`'s budget: Claude Code's
 * `CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS`, or its default.
 *
 * @param env - The hook's environment.
 * @returns Milliseconds to spend sending.
 */
export const sessionEndBudget = (env: HookEnv): number => {
  const set = Number(env.CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS);
  const budget = Number.isFinite(set) && set > 0 ? set : SESSION_END_BUDGET_MS;
  return Math.max(0, budget - SESSION_END_MARGIN_MS);
};

/**
 * `SessionEnd`: records that the session ended, then ships each log, the
 * session's own first, until the budget runs out or a send fails.
 *
 * @param context - The hook's context.
 * @returns No output.
 */
export const sessionEndHook: HookHandler = async (context) => {
  const deadline = Date.now() + sessionEndBudget(context.env);
  const now = context.now();
  const ended = await updateState(
    context.paths,
    context.session,
    (state) => ({ ...state, endedAt: now }),
    now,
    // No longer than the budget: the lock may be busy.
    { waitMs: Math.min(LOCK_WAIT_MS, timeLeft(deadline)) },
  );
  if (ended === null || !ended.state.share) return null;
  const logs = [
    MAIN_LOG,
    ...Object.keys(ended.state.logs).filter((log) => log !== MAIN_LOG),
  ];
  for (const log of logs) {
    const result = await shipLog({
      ...shipJob(
        context,
        log,
        log === MAIN_LOG ? context.input.transcript_path : undefined,
      ),
      deadline,
      final: log === MAIN_LOG,
    });
    // One failure says enough: the rest would likely fail the same way.
    if (result?.failure !== undefined) break;
  }
  return null;
};
