/**
 * The Node check (Claude plugin spec §4.6, Decision 66): with Node older than the package's `engines` minimum, `SessionStart` says once that the hooks need a newer Node. Pure, and free of dependencies, so that its script runs on an old Node.
 *
 * @packageDocumentation
 */

import { contextOutput, type HookOutput } from './output.js';

/** The oldest Node the hooks run on: the package's `engines.node` minimum. */
export const MIN_NODE = '24.22.2';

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

/** The `SessionStart` sources that continue a session, where it was said. */
const CONTINUING = ['compact', 'resume'];

/**
 * The hook input's `source`, read without a schema.
 *
 * @param stdin - The hook input's text.
 * @returns The source, or `undefined`.
 */
const sourceOf = (stdin: string): string | undefined => {
  try {
    const input: unknown = JSON.parse(stdin);
    if (typeof input === 'object' && input !== null && 'source' in input)
      return typeof input.source === 'string' ? input.source : undefined;
  } catch {
    // Not JSON: treated as a session's start.
  }
  return undefined;
};

/**
 * The Node check's output.
 *
 * @param version - The Node running the check (`process.version`).
 * @param stdin - The `SessionStart` hook input's text.
 * @returns Nothing on a new enough Node, or when a compacted or resumed
 *   session already heard it; otherwise a message for the user and for
 *   Claude.
 */
export const nodeCheck = (
  version: string,
  stdin: string,
): HookOutput | null => {
  if (meetsMinimum(version)) return null;
  const source = sourceOf(stdin);
  if (source !== undefined && CONTINUING.includes(source)) return null;
  const message = `The Jeeves plugin's hooks need Node ${MIN_NODE} or later, and this machine runs Node ${version}, so they are off. Install Node ${MIN_NODE} or later and start a new session.`;
  return contextOutput(
    'SessionStart',
    `Tell the user, once: ${message}`,
    message,
  );
};
