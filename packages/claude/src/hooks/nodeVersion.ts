/**
 * The Node check (Claude plugin spec §4.6, Decision 66): with Node older than the hooks need, `SessionStart` says once that the hooks need a newer Node. In a Claude Code cloud session it tells Claude alone, which tells the user unless it is a claude.ai project's main thread: that runs on an environment nobody can give a newer Node. Pure, and free of dependencies, so that its script runs on an old Node.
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
 * (`CLAUDE_CODE_REMOTE` set, as the hooks' settings read it). A claude.ai
 * project's main thread runs on one that nobody can configure, and nothing
 * in its environment tells it apart from one that can be: only Claude knows
 * its role.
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
 * @returns Nothing on a new enough Node, or when a compacted or resumed
 *   session already heard it. In a cloud session, a note for Claude alone,
 *   to pass on unless it is a project's main thread; elsewhere a message for
 *   the user and for Claude.
 */
export const nodeCheck = (
  version: string,
  stdin: string,
  env: Record<string, string | undefined> = {},
): HookOutput | null => {
  if (meetsMinimum(version)) return null;
  if (continuesSession(sourceOf(stdin))) return null;
  const values = { min: MIN_NODE, version };
  if (isCloud(env))
    return contextOutput('SessionStart', fillTemplate(nodeCloud, values));
  const message = fillTemplate(nodeLocal, values);
  return contextOutput(
    'SessionStart',
    `Tell the user, once: ${message}`,
    message,
  );
};
