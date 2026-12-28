/**
 * The transcript hooks (Claude plugin spec §4.7; server spec 3.23, Design 16): `Stop` and `PreCompact` ship the conversation in the session's log, and `SessionEnd` records the end and ships within its short budget, the last chunk marked `final`. They write no output. Read and write the state file, the shared file and the plugin's own log; send requests.
 *
 * @packageDocumentation
 */

import type { HookContext, HookHandler } from '../context.js';
import type { HookEnv } from '../settings.js';
import { otherInstances } from '../sharing/file.js';
import { LOCK_WAIT_MS } from '../state/lock.js';
import { updateState } from '../state/store.js';
import { hear, settle, type Whose } from './follow.js';
import { logPathOf } from './ownLog.js';
import { permitFor } from './permit.js';
import { awaitReply } from './reply.js';
import { type ShipJob, shipLog, timeLeft } from './ship.js';
import type { ShipResult } from './shipState.js';
import { tradeTicket } from './ticket.js';

/**
 * Sending stops after this long, within the hooks' timeout: what arrived is
 * noted, and the rest goes next time.
 */
export const SEND_BUDGET_MS = 20_000;

/** `SessionEnd`'s budget when Claude Code's variable doesn't set one. */
export const SESSION_END_BUDGET_MS = 1500;

/** Kept back from `SessionEnd`'s budget, for the hook to start and stop. */
const SESSION_END_MARGIN_MS = 300;

/**
 * The job for a session's log.
 *
 * @param context - The hook's context.
 * @param whose - The session; the hook's own by default.
 * @returns The job.
 */
export const shipJob = (
  context: HookContext,
  { paths, session }: Whose = context,
): ShipJob => {
  const { instance } = context;
  const { remote } = context.settings;
  const email = context.env.CLAUDE_CODE_USER_EMAIL;
  return {
    paths,
    session,
    participant: remote && email !== undefined && email !== '' ? email : null,
    client: { name: instance.plugin, version: context.version },
    target: { publicUrl: instance.publicUrl, fetch: context.fetch },
    permit: (state, leftMs) => permitFor(context, state, leftMs),
    others: ({ sessionId }) => otherInstances(context, sessionId),
    now: context.now,
  };
};

/**
 * Ships a session's log, and follows what the instance says of its sharing.
 *
 * @param context - The hook's context.
 * @param changes - What differs from the session's usual job.
 * @param whose - The session; the hook's own by default.
 * @returns What it did, if anything.
 */
export const ship = async (
  context: HookContext,
  changes: Partial<ShipJob>,
  whose: Whose = context,
): Promise<ShipResult | null> => {
  // A hook with a deadline waits no longer for a busy lock.
  const soon = (): Whose => ({
    ...whose,
    waitMs: Math.min(LOCK_WAIT_MS, Math.max(0, timeLeft(changes.deadline))),
  });
  await settle(context, soon());
  const result = await shipLog({ ...shipJob(context, whose), ...changes });
  if (result?.sharing !== undefined)
    await hear(context, soon(), result.sharing);
  return result;
};

/**
 * `Stop` and `PreCompact`: ships the session's log, the turn's last reply
 * included, with the pass its ticket is traded for where it has none yet.
 * While sharing is off, only asks whether it still is.
 *
 * @param context - The hook's context.
 * @returns No output.
 */
export const stopHook: HookHandler = async (context) => {
  const deadline = Date.now() + SEND_BUDGET_MS;
  await tradeTicket(context).catch(() => undefined);
  await awaitReply(context).catch(() => undefined);
  await ship(context, { path: logPathOf(context), deadline, looks: true });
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
 * `SessionEnd`: records that the session ended, then ships its log until the
 * budget runs out.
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
  if (ended !== null)
    await ship(context, {
      path: logPathOf(context),
      deadline,
      final: true,
    });
  return null;
};
