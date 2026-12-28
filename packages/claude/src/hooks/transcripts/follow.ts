/**
 * Follows what an instance says of a session's sharing (server spec 3.23, Designs 5, 16 and 19). At `off` or `denied`, and while another plugin's instance has the session, it pauses: what is said meanwhile is never sent, and the log the plugin writes itself is deleted, with the files that wait for Claude to send them. At the next `on` it goes on from the log's end. Reads and writes the state file and the shared file; deletes the plugin's own log and those files.
 *
 * @packageDocumentation
 */

import { rm } from 'node:fs/promises';

import type { SharingState } from '../../contracts/sharing.js';
import type { Sending, StateFile } from '../../contracts/stateFile.js';
import type { HookContext } from '../context.js';
import { changeSharing, readSharing } from '../sharing/file.js';
import type { StatePaths } from '../state/paths.js';
import { type NewSession, readState, updateState } from '../state/store.js';
import { endOfLog } from './logTail.js';
import { outboxOf, ownLogOf } from './ownLog.js';
import { MAIN_LOG, mainLog } from './shipState.js';

/** Which session is meant: the hook's own, or one that is caught up. */
export interface Whose {
  paths: StatePaths;
  session: NewSession;
  /** How long to wait for a busy lock, where the hook has little time. */
  waitMs?: number;
}

/** The state with the session paused. */
const paused = (state: StateFile, own: boolean): StateFile => ({
  ...state,
  // The plugin's own log starts again from nothing.
  ...(own ? { logs: {} } : {}),
  sending: {
    ...state.sending,
    paused: true,
    ticket: undefined,
    outbox: undefined,
  },
});

/** The state with the session going on from where its log ends. */
const goingOn = (state: StateFile, end: number): StateFile => {
  const entry = mainLog(state);
  return {
    ...state,
    logs:
      entry === undefined
        ? state.logs
        : {
            ...state.logs,
            [MAIN_LOG]: { ...entry, acked: Math.max(entry.acked, end) },
          },
    sending: { ...state.sending, paused: undefined },
  };
};

/**
 * Pauses a session, or has it go on, as its instance says.
 *
 * @param context - The hook's context.
 * @param whose - The session.
 * @param sharing - What the instance says of it.
 * @param more - What else to keep of what it said.
 * @returns `false` where it should have paused, but the state stayed locked.
 */
export const follow = async (
  context: HookContext,
  { paths, session, waitMs }: Whose,
  sharing: SharingState,
  more: Pick<Sending, 'ticket' | 'project' | 'outbox'> = {},
): Promise<boolean> => {
  const now = context.now();
  const before = await readState(paths.file);
  if (sharing === 'off' || sharing === 'denied') {
    if (before?.sending?.paused === true) return true;
    const log = ownLogOf(paths);
    const update = await updateState(
      paths,
      session,
      (state) => paused(state, mainLog(state)?.path === log),
      now,
      { waitMs },
    );
    await rm(log, { force: true });
    await rm(outboxOf(context, session.sessionId), {
      recursive: true,
      force: true,
    });
    return update !== null;
  }
  if (sharing !== 'on') return true;
  const resumes = before?.sending?.paused === true;
  if (!resumes && Object.keys(more).length === 0) return true;
  const path = before === null ? undefined : mainLog(before)?.path;
  const end = resumes && path !== undefined ? await endOfLog(path) : 0;
  await updateState(
    paths,
    session,
    (state) => {
      const on = resumes ? goingOn(state, end) : state;
      return { ...on, sending: { ...on.sending, ...more } };
    },
    now,
    { waitMs },
  );
  return true;
};

/**
 * Brings the session's state in line with the file the plugins share: this
 * instance goes on where that names it, and pauses where it names another, so
 * that no text goes to two. It pauses too where its own last answer there was
 * no: the hook that heard it may not have got to the state, or the state is a
 * new one.
 *
 * @param context - The hook's context.
 * @param whose - The session.
 * @returns `false` where it should have paused, but couldn't.
 */
export const settle = async (
  context: HookContext,
  whose: Whose,
): Promise<boolean> => {
  const { plugin, sharing } = context.instance;
  // One without `server_sharing` has no part in it.
  if (sharing !== true) return true;
  const file = await readSharing(context, whose.session.sessionId).catch(
    () => null,
  );
  if (file === null) return true;
  const own = Object.hasOwn(file.instances, plugin)
    ? file.instances[plugin]
    : undefined;
  if (own?.mustPause === true) {
    if (!(await follow(context, whose, 'off'))) return false;
    await changeSharing(
      context,
      ({ instances, ...rest }) => ({
        ...rest,
        instances: {
          ...instances,
          [plugin]: { ...instances[plugin], mustPause: undefined },
        },
      }),
      whose.session.sessionId,
      { waitMs: whose.waitMs },
    );
  }
  if (file.chosen !== null)
    return follow(context, whose, file.chosen === plugin ? 'on' : 'off');
  const said = own?.answer?.sharing;
  return said === 'off' || said === 'denied'
    ? follow(context, whose, said)
    : true;
};

/**
 * Notes what an instance said of sharing in answer to a send, where it wasn't
 * what the file the plugins share says, and follows it.
 *
 * @param context - The hook's context.
 * @param whose - The session.
 * @param sharing - What it said.
 */
export const hear = async (
  context: HookContext,
  whose: Whose,
  sharing: SharingState,
): Promise<void> => {
  const { plugin } = context.instance;
  await changeSharing(
    context,
    (file) => {
      if (!Object.hasOwn(file.instances, plugin)) return null;
      const own = file.instances[plugin];
      if (own.answer?.sharing === sharing) return null;
      const decided = sharing === 'on' || sharing === 'off';
      return {
        ...file,
        instances: {
          ...file.instances,
          [plugin]: {
            ...own,
            // The nearest setting it had before is the likeliest to have changed.
            answer: {
              sharing,
              level: decided ? (own.answer?.level ?? 'person') : null,
              tell: false,
            },
          },
        },
      };
    },
    whose.session.sessionId,
    { waitMs: whose.waitMs },
  );
  await follow(context, whose, sharing);
};
