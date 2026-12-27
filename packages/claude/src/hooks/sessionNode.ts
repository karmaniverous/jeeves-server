/**
 * Makes the hooks' own Node the session's `node` too (server Decision 235), for everything Claude runs: a claude.ai project's main thread starts on the image's Node 22, and has no setup script that could change it. Claude Code runs the lines a `SessionStart` hook adds to `CLAUDE_ENV_FILE` before each command. Runs on an old Node: Node built-ins only. Writes beside that Node, in its npm settings, and to that file.
 *
 * @packageDocumentation
 */

import { randomUUID } from 'node:crypto';
import {
  appendFile,
  mkdir,
  readFile,
  realpath,
  rename,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { versionOf } from './nodeSource.js';
import { meetsMinimum } from './nodeVersion.js';
import { isRunnable } from './ownNode.js';
import type { HookEnv } from './settings.js';

/** What comes with a Node, and goes with it. */
const TOOLS = ['npm', 'npx', 'corepack'];

/**
 * Puts the tools of the image's Node beside the link to it. A downloaded Node
 * brings none: the image's `npm` then runs on it, as it starts `node` from
 * `PATH`.
 *
 * @param node - The hooks' own Node.
 */
const linkTools = async (node: string): Promise<void> => {
  const bin = dirname(node);
  const from = dirname(await realpath(node));
  for (const tool of TOOLS)
    if (await isRunnable(join(from, tool)))
      // It is there when another hook of this start was first.
      await symlink(join(from, tool), join(bin, tool)).catch(() => undefined);
};

/**
 * The folder npm installs globally in, unless its settings say otherwise.
 *
 * @param node - The Node it runs on, its path followed through links.
 * @returns The folder.
 */
const npmPrefix = (node: string): string => dirname(dirname(node));

/**
 * Reads npm's settings. They can hold a token, so whoever copies them keeps
 * who may read them.
 *
 * @param file - The settings file.
 * @returns Its text and mode, or `null` when it can't be read.
 */
const readSettings = async (
  file: string,
): Promise<{ text: string; mode: number } | null> => {
  try {
    const [text, { mode }] = [await readFile(file, 'utf8'), await stat(file)];
    return { text, mode };
  } catch {
    return null;
  }
};

/**
 * Keeps npm's global folder where it was. npm takes it from where the running
 * Node is, and what is installed there would else be out of its sight. Its
 * global settings are found the same way, so those come along, unless the new
 * Node has some of its own.
 *
 * @param node - The hooks' own Node.
 * @param was - The Node the session had.
 */
const keepGlobals = async (node: string, was: string): Promise<void> => {
  const prefix = npmPrefix(was);
  const settings = join('etc', 'npmrc');
  const file = join(npmPrefix(await realpath(node)), settings);
  const there = await readSettings(file);
  if (there !== null && /^\s*prefix\s*=/m.test(there.text)) return;
  const kept = there ?? (await readSettings(join(prefix, settings)));
  await mkdir(dirname(file), { recursive: true });
  // In one step: the hooks of a start run at once, and npm may read it.
  const temporary = `${file}.${randomUUID()}.tmp`;
  // The last value of a setting counts: a prefix the old settings have stays.
  await writeFile(temporary, `prefix=${prefix}\n${kept?.text ?? ''}`, {
    mode: kept?.mode,
  });
  await rename(temporary, file);
};

/**
 * The line that puts the hooks' own Node first on `PATH`, unless the `node`
 * a command finds is new enough: a shell's profile can bring another one than
 * the hooks find.
 *
 * @param node - The hooks' own Node.
 * @param min - The oldest Node that is new enough.
 * @returns The shell line.
 */
const firstOnPath = (node: string, min: string): string => {
  const quoted = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`;
  const older = `[ "$(printf '%s\\n' v${min} "$(node -v 2>/dev/null)" | sort -V | head -n 1)" != v${min} ]`;
  return `if [ "$(command -v node)" != ${quoted(node)} ] && ${older}; then export PATH=${quoted(dirname(node))}:"$PATH"; fi\n`;
};

/**
 * Makes the hooks' own Node, once set up, the session's.
 *
 * @param node - The hooks' own Node.
 * @param was - The Node the session has: the one that runs this.
 * @param min - The oldest Node that is new enough.
 * @param env - The hook's environment. Without `CLAUDE_ENV_FILE`, which only
 *   a session's start gets, nothing is done.
 */
export const useInSession = async (
  node: string,
  was: string,
  min: string,
  env: HookEnv,
): Promise<void> => {
  const file = env.CLAUDE_ENV_FILE ?? '';
  // One that doesn't run would leave the session without a Node.
  if (file === '' || !meetsMinimum(await versionOf(node, env), min)) return;
  // Each on its own: a folder that can't be written to takes nothing else along.
  await Promise.allSettled([
    linkTools(node),
    keepGlobals(node, was),
    appendFile(file, firstOnPath(node, min)),
  ]);
};
