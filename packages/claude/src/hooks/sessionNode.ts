/**
 * Makes the hooks' own Node the session's `node` too (server Decision 235), for everything Claude runs: a claude.ai project's main thread starts on the image's Node 22, and has no setup script that could change it. Claude Code runs the lines a `SessionStart` hook adds to `CLAUDE_ENV_FILE` before each command. Runs on an old Node: Node built-ins only. Writes beside that Node, in its npm settings, and to that file.
 *
 * @packageDocumentation
 */

import {
  appendFile,
  mkdir,
  readFile,
  realpath,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';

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
 * Keeps npm's global folder where it was. npm takes it from where the running
 * Node is, and what is installed there would else be out of its sight. Its
 * global settings are found the same way, so those come along.
 *
 * @param node - The hooks' own Node.
 * @param was - The Node the session had.
 */
const keepGlobals = async (node: string, was: string): Promise<void> => {
  const prefix = npmPrefix(was);
  const settings = join('etc', 'npmrc');
  const had = await readFile(join(prefix, settings), 'utf8').catch(() => '');
  const file = join(npmPrefix(await realpath(node)), settings);
  await mkdir(dirname(file), { recursive: true });
  // The last value of a setting counts: a prefix set there stays. A file that
  // is there already stays too: the session may have changed it since.
  await writeFile(file, `prefix=${prefix}\n${had}`, { flag: 'wx' });
};

/**
 * The line that puts a folder first on `PATH`, once.
 *
 * @param dir - The folder.
 * @returns The shell line.
 */
const firstOnPath = (dir: string): string => {
  const quoted = `'${dir.replaceAll("'", `'\\''`)}'`;
  return `case "$PATH" in ${quoted}:*) ;; *) export PATH=${quoted}:"$PATH" ;; esac\n`;
};

/**
 * Makes the hooks' own Node, once set up, the session's.
 *
 * @param node - The hooks' own Node.
 * @param was - The Node the session has: the one that runs this.
 * @param env - The hook's environment. Without `CLAUDE_ENV_FILE`, which only
 *   a session's start gets, nothing is done.
 */
export const useInSession = async (
  node: string,
  was: string,
  env: HookEnv,
): Promise<void> => {
  const file = env.CLAUDE_ENV_FILE;
  if (file === undefined || file === '') return;
  // Each on its own: a folder that can't be written to takes nothing else along.
  await Promise.allSettled([
    linkTools(node),
    keepGlobals(node, was),
    appendFile(file, firstOnPath(dirname(node))),
  ]);
};
