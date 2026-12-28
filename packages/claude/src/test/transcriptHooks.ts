/**
 * Set-up for the transcript hook tests: a temporary plugin with sharing on, a fake `/event`, the session's log, and a runner. Test support only.
 *
 * @packageDocumentation
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { runHook } from '../hooks/run.js';
import type { HookEnv } from '../hooks/settings.js';
import { type EventServer, eventServer } from './eventServer.js';
import { stdinOf } from './hookInputs.js';
import { hookRun, type TempPlugin, tempPlugin } from './hookPlugin.js';
import { claude, user } from './logRows.js';

/** Sharing on for the recorded session's folder, with a key. */
export const SHARING: HookEnv = {
  CLAUDE_PLUGIN_OPTION_SHARE_TRANSCRIPTS: 'true',
  CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS: '["/home/ann/work"]',
  CLAUDE_PLUGIN_OPTION_MCP_KEY: 'key-1',
};

/**
 * A log line in which the person says something.
 *
 * @param text - What they say.
 * @returns The line, without its newline.
 */
export const said = (text: string): string => JSON.stringify(user(text));

/** A log line that is no conversation. */
export const TOOL_CALL = JSON.stringify(
  claude([{ type: 'tool_use', name: 'Bash', input: { command: 'ls' } }]),
);

/** The plugins made, to remove after each test. */
const made: TempPlugin[] = [];

/** Removes the plugins {@link setUp} made. */
export const removePlugins = async (): Promise<void> => {
  for (const plugin of made.splice(0)) await plugin.remove();
};

/**
 * A plugin, a fake `/event`, and the session's log with these lines.
 *
 * @param lines - The log's lines.
 * @returns The plugin, the server, and the log's path.
 */
export const setUp = async (lines: string[]) => {
  const plugin = await tempPlugin();
  made.push(plugin);
  const server = eventServer();
  await mkdir(plugin.home, { recursive: true });
  const log = join(plugin.home, 'main.jsonl');
  await writeFile(log, lines.map((l) => `${l}\n`).join(''));
  return { plugin, server, log };
};

/**
 * Runs a hook.
 *
 * @param p - The plugin.
 * @param server - The fake `/event`.
 * @param event - The hook.
 * @param input - The recorded input.
 * @param changes - Changes to it.
 * @param env - The environment.
 * @returns The hook's output.
 */
export const run = (
  p: TempPlugin,
  server: EventServer,
  event: string,
  input: object,
  changes: Record<string, unknown>,
  env: HookEnv = SHARING,
) =>
  runHook(
    event,
    // Most logs here lack the recorded reply, which a hook would wait for.
    hookRun(
      p,
      stdinOf(input, { last_assistant_message: undefined, ...changes }),
      { env, fetch: server.fetch },
    ),
  );
