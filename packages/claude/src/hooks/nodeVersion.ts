/**
 * The Node check (Claude plugin spec §4.6, Decision 66): with Node older than the hooks need, `SessionStart` says once that the hooks need a newer Node. In a Claude Code cloud session, where the hooks get a Node of their own (`ownNode.ts`), it runs in that one and has nothing to say, unless that couldn't be set up: then it tells Claude why, to tell the user. Pure, and free of dependencies, so that its script runs on an old Node.
 *
 * @packageDocumentation
 */

import nodeCloud from '../../content/hooks/node-cloud.md';
import nodeLocal from '../../content/hooks/node-local.md';
import { parseJson } from './json.js';
import { contextOutput, type HookOutput } from './output.js';
import { continuesSession } from './sessionStart.js';
import { fillTemplate } from './template.js';

/**
 * The oldest Node the hooks run on: Node 24 (Claude plugin spec §4.6), from
 * the first release with `http.setGlobalProxyFromEnv()`, which the hook
 * script calls to send its requests through the environment's proxy. It
 * concerns the user's machine, not the server's, whose minimum is the
 * package's `engines`.
 */
export const MIN_NODE = '24.14.0';

/**
 * The oldest Node jeeves-tools runs on, its `engines.node`, which
 * `jeeves-admin`'s hooks need: higher than the other plugins' hooks do.
 */
export const MIN_TOOLS_NODE = '24.22.2';

/**
 * The variable that tells a hook script it runs in the hooks' own Node, not
 * in the session's `node`, which is too old: that Node's path.
 */
export const OWN_NODE_ENV = 'JEEVES_HOOKS_NODE';

/** The variable that tells a hook script why there is no such Node. */
export const OWN_NODE_FAILURE_ENV = 'JEEVES_HOOKS_NODE_FAILURE';

/**
 * Why the hooks' own Node isn't there, for a message.
 *
 * @param env - The hook's environment.
 * @returns The reason.
 */
export const ownNodeFailure = (
  env: Record<string, string | undefined>,
): string => env[OWN_NODE_FAILURE_ENV] ?? 'no reason was given';

/**
 * A version's numbers.
 *
 * @param version - `v24.1.0` or `24.1.0`.
 * @returns Major, minor and patch; a part that isn't a number reads as 0.
 */
const parts = (version: string): number[] =>
  version
    .replace(/^v/, '')
    .split('.')
    .slice(0, 3)
    .map((part) => Number.parseInt(part, 10) || 0);

/**
 * Whether a Node version is at least the minimum.
 *
 * @param version - The version (`process.version`).
 * @param min - The minimum.
 * @returns Whether it is.
 */
export const meetsMinimum = (
  version: string,
  min: string = MIN_NODE,
): boolean => {
  const have = parts(version);
  const need = parts(min);
  for (let i = 0; i < 3; i++) {
    const a = have[i] ?? 0;
    const b = need[i] ?? 0;
    if (a !== b) return a > b;
  }
  return true;
};

/**
 * The hook input's `source`, read without a schema.
 *
 * @param stdin - The hook input's text.
 * @returns The source, or `undefined`.
 */
const sourceOf = (stdin: string): string | undefined => {
  const input = parseJson(stdin);
  return typeof input === 'object' &&
    input !== null &&
    'source' in input &&
    typeof input.source === 'string'
    ? input.source
    : undefined;
};

/**
 * Whether the session runs in a Claude Code cloud environment
 * (`CLAUDE_CODE_REMOTE` set, as the hooks' settings read it).
 *
 * @param env - The environment (`process.env`).
 * @returns Whether it does.
 */
export const isCloud = (env: Record<string, string | undefined>): boolean =>
  (env.CLAUDE_CODE_REMOTE ?? '').trim() !== '';

/**
 * The Node check's output.
 *
 * @param version - The Node running the check (`process.version`).
 * @param stdin - The `SessionStart` hook input's text.
 * @param env - The environment (`process.env`).
 * @returns Nothing on a new enough Node, or when the session already
 *   heard it: a compacted one, and a resumed one on the same computer. In a cloud session, a note for Claude, to pass
 *   on; elsewhere a message for the user and for Claude.
 */
export const nodeCheck = (
  version: string,
  stdin: string,
  env: Record<string, string | undefined>,
): HookOutput | null => {
  if (meetsMinimum(version)) return null;
  const source = sourceOf(stdin);
  // A resumed cloud session can get a fresh container, with no Node any more.
  if (isCloud(env) ? source === 'compact' : continuesSession(source))
    return null;
  const values = { min: MIN_NODE, version };
  if (isCloud(env))
    return contextOutput(
      'SessionStart',
      fillTemplate(nodeCloud, { ...values, reason: ownNodeFailure(env) }),
    );
  const message = fillTemplate(nodeLocal, values);
  return contextOutput(
    'SessionStart',
    `Tell the user, once: ${message}`,
    message,
  );
};
