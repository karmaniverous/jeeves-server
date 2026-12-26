/**
 * Runs one `jeeves-admin` hook by its event name, failing open: unreadable input or an error writes nothing. No Node minimum of its own: on a Node too old for jeeves-tools, where the launcher found no other, the start hook is what says so.
 *
 * @packageDocumentation
 */

import { type HookInput, parseHookInput } from '../hooks/input.js';
import type { HookOutput } from '../hooks/output.js';
import type { HookEnv } from '../hooks/settings.js';
import { guardHook } from './guard.js';
import { type NpmInstall, npmInstall } from './install.js';
import { startHook } from './start.js';

/** Where an admin hook runs. */
export interface AdminRun {
  /** What the hook read on stdin. */
  stdin: string;
  env: HookEnv;
  /** The plugin's `hooks/` folder. */
  hooksDir: string;
  /** The Node running the hook; defaults to `process.version`. */
  nodeVersion?: string;
  /** The operating system; defaults to `process.platform`. */
  platform?: NodeJS.Platform;
  /** Sends requests; defaults to the global `fetch`. */
  fetch?: typeof fetch;
  /** Installs the package file; defaults to running `npm`. */
  install?: NpmInstall;
}

/** What an admin hook works from. */
export type AdminContext = Omit<Required<AdminRun>, 'stdin'> & {
  input: HookInput;
};

/** An admin hook: its output, or `null` for none. */
export type AdminHook = (context: AdminContext) => Promise<HookOutput | null>;

/** The hooks, by the event argument `hooks.json` passes. */
export const ADMIN_HOOKS: Readonly<Record<string, AdminHook>> = {
  'session-start': startHook,
  'pre-tool-use': guardHook,
};

/**
 * Runs a hook.
 *
 * @param event - The event argument (`session-start`, `pre-tool-use`).
 * @param run - Its stdin, environment and folder.
 * @returns Its output, or `null`: none, an unknown event, input it can't
 *   read, or a failure.
 */
export const runAdminHook = async (
  event: string | undefined,
  { stdin, ...run }: AdminRun,
): Promise<HookOutput | null> => {
  const hook =
    event !== undefined && Object.hasOwn(ADMIN_HOOKS, event)
      ? ADMIN_HOOKS[event]
      : null;
  const input = parseHookInput(stdin);
  if (hook === null || input === null) return null;
  try {
    return await hook({
      nodeVersion: process.version,
      platform: process.platform,
      fetch,
      install: npmInstall,
      ...run,
      input,
    });
  } catch {
    return null;
  }
};
