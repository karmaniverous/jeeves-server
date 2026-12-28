/**
 * Whether the network a session runs in lets the plugin's hooks reach the instance (server spec 3.23, Design 19). A claude.ai project's main chat starts in an environment of Claude's own, whose network refuses the instance and which nobody can change; it can move to another one later, and nothing in its surroundings names the one it is in. So it is tried out each time. Sends one request, which carries nothing.
 *
 * @packageDocumentation
 */

import type { StateFile } from '../../contracts/stateFile.js';
import type { HookContext } from '../context.js';

/** Where an instance answers anybody. */
export const HEALTH_PATH = '/health';

/** How long the instance may take. A proxy refuses at once. */
export const REACH_TIMEOUT_MS = 3000;

/**
 * Whether a proxy refused to open a connection to the instance. Node gives
 * the proxy's answer only in the text of an error's cause.
 *
 * @param error - What `fetch` threw.
 * @returns Whether it did.
 */
export const proxyRefused = (error: unknown): boolean => {
  for (let at = error; at instanceof Error; at = at.cause)
    if (at.message.includes('Proxy response (403)')) return true;
  return false;
};

/** What each run of a hook found, so that it asks once and goes by one answer. */
const found = new WeakMap<HookContext, Promise<boolean>>();

/** Whether the network refuses the instance. Anything else that goes wrong is no such refusal: the hooks then try, and count it. */
const tryOut = async (
  { instance, fetch }: HookContext,
  timeoutMs: number,
): Promise<boolean> => {
  try {
    const response = await fetch(`${instance.publicUrl}${HEALTH_PATH}`, {
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    await response.body?.cancel();
    return false;
  } catch (error) {
    return proxyRefused(error);
  }
};

/**
 * Whether the hooks have no way to the instance, so that they leave a claude.ai
 * project's main chat to Claude without trying.
 *
 * @param context - The hook's context.
 * @param state - The session's state.
 * @param leftMs - How long the hook still has, if it may not take its time.
 * @returns Whether it is so now. Never for any other session: there the hooks
 *   try, and what fails is the person's to hear of.
 */
export const isShutOff = (
  context: HookContext,
  { sending }: StateFile,
  leftMs = Infinity,
): Promise<boolean> => {
  if (sending?.mainChat === undefined) return Promise.resolve(false);
  const answer =
    found.get(context) ??
    tryOut(context, Math.max(0, Math.min(REACH_TIMEOUT_MS, leftMs)));
  found.set(context, answer);
  return answer;
};
