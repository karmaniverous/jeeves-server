/**
 * Runs one hook by its event name, failing open: a hook whose input, instance file or state can't be read, or that throws, writes nothing and lets Claude Code carry on (Claude plugin spec §4.6).
 *
 * @packageDocumentation
 */

import { hookContext, type HookHandler, type HookRun } from './context.js';
import { meetsMinimum } from './nodeVersion.js';
import type { HookOutput } from './output.js';
import { subagentStartHook, userPromptSubmitHook } from './promptHooks.js';
import { sessionStartHook } from './sessionStartHook.js';
import { stopSharingHook } from './sharing/stop.js';
import { postToolUseHook, preToolUseHook } from './toolHooks.js';
import { catchUpHook } from './transcripts/catchUp.js';
import { sessionEndHook, stopHook } from './transcripts/hooks.js';
import { outboxReadHook } from './transcripts/outbox.js';

/** The hooks, by the event argument `hooks.json` passes. */
export const HOOKS: Readonly<Record<string, HookHandler>> = {
  'session-start': sessionStartHook,
  'subagent-start': subagentStartHook,
  'user-prompt-submit': userPromptSubmitHook,
  'pre-tool-use': preToolUseHook,
  'post-tool-use': postToolUseHook,
  'outbox-read': outboxReadHook,
  stop: stopHook,
  'stop-sharing': stopSharingHook,
  'pre-compact': stopHook,
  'session-end': sessionEndHook,
  'session-catch-up': catchUpHook,
};

/**
 * Runs a hook.
 *
 * @param event - The event argument (`session-start`, `pre-tool-use`, …).
 * @param run - Its stdin, environment, folder and clock.
 * @returns Its output, or `null`: none, an unknown event, a Node older than
 *   the hooks need (the Node check says so), or a failure.
 */
export const runHook = async (
  event: string | undefined,
  run: HookRun,
): Promise<HookOutput | null> => {
  const handler =
    event !== undefined && Object.hasOwn(HOOKS, event) ? HOOKS[event] : null;
  if (handler === null || !meetsMinimum(run.nodeVersion ?? process.version))
    return null;
  try {
    const context = await hookContext(run);
    return context === null ? null : await handler(context);
  } catch {
    return null;
  }
};
