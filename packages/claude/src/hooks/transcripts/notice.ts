/**
 * The transcript failure notice (Claude plugin spec §4.7, §4.13): at a session's start, when any state file changed in the last 7 days has 3 or more failed sends since the last notice, Claude tells the user once, with the likely cause, and each file's count since the notice goes back to 0. Reads and writes state files.
 *
 * @packageDocumentation
 */

import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

import type { HookContext } from '../context.js';
import { statePaths } from '../state/paths.js';
import { readState, updateState } from '../state/store.js';
import { fill } from '../text.js';

/** How far back the notice looks. */
export const NOTICE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** Failed sends since the last notice that make one. */
export const NOTICE_AFTER = 3;

/** A state file's name. */
const STATE_FILE = /^([\w-]{1,128})\.json$/;

/**
 * A failed send's status, for the user.
 *
 * @param status - An HTTP status, or why there was none.
 * @returns The words.
 */
export const describeStatus = (status: number | string | null): string => {
  if (typeof status === 'number')
    return `the instance answered HTTP ${String(status)}`;
  switch (status) {
    case 'network':
      return "the instance couldn't be reached";
    case 'unmatched':
      return 'no transcript route took the chunks';
    case 'invalid':
      return "the instance's answer couldn't be read";
    case 'noKey':
      return 'no `mcp_key` is set';
    default:
      return 'the sends failed';
  }
};

/** A session with failures since the last notice. */
interface Failing {
  id: string;
  cwd: string;
  lastAt: string | null;
  lastStatus: number | string | null;
}

/**
 * The sessions changed in the window with failures since the last notice.
 *
 * @param folder - The state folder.
 * @returns Each such session, and whether any reached the threshold.
 */
const failingSessions = async (
  folder: string,
): Promise<{ failing: Failing[]; noticed: boolean }> => {
  // The hook that calls this created the folder with its own state.
  const names = await readdir(folder);
  const failing: Failing[] = [];
  let noticed = false;
  for (const name of names) {
    const id = STATE_FILE.exec(name)?.[1];
    if (id === undefined) continue;
    const file = join(folder, name);
    try {
      if (Date.now() - (await stat(file)).mtimeMs > NOTICE_WINDOW_MS) continue;
      const state = await readState(file);
      if (state === null || state.failures.sinceNotice === 0) continue;
      if (state.failures.sinceNotice >= NOTICE_AFTER) noticed = true;
      failing.push({ id, cwd: state.cwd, ...state.failures });
    } catch {
      // A file that can't be read is left alone.
    }
  }
  return { failing, noticed };
};

/**
 * Gives the failure notice once, if it is due, and resets the counts since
 * the last notice.
 *
 * @param context - The `SessionStart` hook's context.
 * @returns The notice, or `null` when none is due.
 */
export const failureNotice = async (
  context: HookContext,
): Promise<string | null> => {
  const { failing, noticed } = await failingSessions(context.paths.folder);
  if (!noticed) return null;
  const now = context.now();
  for (const session of failing)
    await updateState(
      statePaths(context.paths.folder, session.id),
      { sessionId: session.id, cwd: session.cwd, decideShare: () => false },
      (state) => ({
        ...state,
        failures: { ...state.failures, sinceNotice: 0 },
      }),
      now,
    );
  const last = failing.reduce((a, b) =>
    (b.lastAt ?? '') > (a.lastAt ?? '') ? b : a,
  );
  const { instance, settings } = context;
  return fill(settings.remote ? 'failureCloud' : 'failureLocal', {
    name: instance.displayName,
    plugin: instance.plugin,
    host: instance.publicHost,
    status: describeStatus(last.lastStatus),
  });
};
