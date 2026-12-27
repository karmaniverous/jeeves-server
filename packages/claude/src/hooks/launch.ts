/**
 * How a hook script is started (server Decision 234): in the Node that runs this one when that is new enough for it, and, in a Claude Code cloud session where it isn't, in the hooks' own Node, which a session's start sets up and makes the session's `node` too (Decision 235). Where there is none, the script runs in this Node, and says what it says on an old one. On a person's computer nothing is set up. Runs on an old Node: Node built-ins only. May start a process.
 *
 * @packageDocumentation
 */

import { spawn } from 'node:child_process';
import { join } from 'node:path';

import {
  isCloud,
  meetsMinimum,
  MIN_NODE,
  MIN_TOOLS_NODE,
  OWN_NODE_ENV,
  OWN_NODE_FAILURE_ENV,
} from './nodeVersion.js';
import { isRunnable, ownNodePath, setUpOwnNode } from './ownNode.js';
import { useInSession } from './sessionNode.js';
import type { HookEnv } from './settings.js';

/** The launches that set the hooks' Node up: a session's start, whose hooks have the time. The Node check has no event. */
const SETS_UP: readonly (string | undefined)[] = [
  undefined,
  'session-start',
  'session-catch-up',
];

/** What a launch works with. */
export interface Launch {
  /** The script's name, without `.mjs`. */
  script: string;
  /** The event argument, where the script takes one. */
  event: string | undefined;
  /** The plugin's `hooks/` folder. */
  hooksDir: string;
  /** The Node running the launch (`process.version`). */
  nodeVersion: string;
  env: HookEnv;
  /** The user's home folder. */
  home: string;
  /** Sets the hooks' Node up. */
  setUp?: typeof setUpOwnNode;
}

/** How a launch goes on. */
export type Launched =
  /** The script ran in the hooks' own Node, and ended with this exit code. */
  | { ran: true; code: number }
  /** It is still to run, in this Node, with these variables added. */
  | { ran: false; env: Record<string, string> };

/**
 * Runs a script in another Node, which takes over this process's input and
 * output. A signal to end (a hook's timeout) is passed on.
 *
 * @param node - The Node.
 * @param args - The script and its arguments.
 * @param env - Its environment.
 * @returns Its exit code, or `null` when it couldn't start.
 */
const runIn = (
  node: string,
  args: readonly string[],
  env: HookEnv,
): Promise<number | null> =>
  new Promise((resolve) => {
    const child = spawn(node, args, { stdio: 'inherit', env: { ...env } });
    const end = (signal: NodeJS.Signals): void => void child.kill(signal);
    process.once('SIGTERM', end).once('SIGINT', end);
    child.once('error', () => {
      resolve(null);
    });
    child.once('exit', (code) => {
      resolve(code ?? 1);
    });
  });

/**
 * Starts a hook script where it can run.
 *
 * @param launch - What to start, and where.
 * @returns How it went on.
 */
export const launch = async ({
  script,
  event,
  hooksDir,
  nodeVersion,
  env,
  home,
  setUp = setUpOwnNode,
}: Launch): Promise<Launched> => {
  const min = script === 'admin' ? MIN_TOOLS_NODE : MIN_NODE;
  if (meetsMinimum(nodeVersion, min) || !isCloud(env))
    return { ran: false, env: {} };
  const node = ownNodePath(home);
  const sets = SETS_UP.includes(event);
  const failure = sets ? await setUp(home, env) : null;
  if (failure !== null)
    return { ran: false, env: { [OWN_NODE_FAILURE_ENV]: failure } };
  if (!(await isRunnable(node))) return { ran: false, env: {} };
  if (sets) await useInSession(node, process.execPath, min, env);
  const code = await runIn(
    node,
    [join(hooksDir, `${script}.mjs`), ...(event === undefined ? [] : [event])],
    { ...env, [OWN_NODE_ENV]: node },
  );
  return code === null
    ? {
        ran: false,
        env: { [OWN_NODE_FAILURE_ENV]: `${node} could not be started` },
      }
    : { ran: true, code };
};
