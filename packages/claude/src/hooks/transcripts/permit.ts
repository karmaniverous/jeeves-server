/**
 * Whether a session's log may go to this plugin's instance now, and with what (server spec 3.23, Designs 16 and 19): only while the file the plugins share names this instance, with the MCP key where somebody set that up, else with the session's pass. What Claude sends itself, instead or once that failed, is `claudeSends`. An instance whose server has no `server_sharing` is sent to by this machine's settings alone, as before 3.23.0. Reads the shared file.
 *
 * @packageDocumentation
 */

import type { StateFile } from '../../contracts/stateFile.js';
import type { HookContext } from '../context.js';
import { readSharing } from '../sharing/file.js';
import { allowedIn } from '../sharing/session.js';
import { isShutOff } from './reach.js';

/** What a chunk is sent with. */
export type Credential =
  /** The MCP key of a person's own computer. */
  | { via: 'local'; key: string }
  /** The key a cloud environment's proxy adds. */
  | { via: 'networkSecret' }
  /** The session's own pass. */
  | { via: 'pass'; pass: string };

/** What a session may do. */
export type Permit =
  /** Send its log. */
  | { kind: 'send'; credential: Credential }
  /** Sharing is off: ask whether it still is, without any text. */
  | { kind: 'look'; credential: Credential }
  /** Sharing is on here, but no key is set. */
  | { kind: 'noKey' };

/**
 * The session's pass, while it is good.
 *
 * @param state - The session's state.
 * @param now - The time, ISO.
 * @returns What to send with, or `null`.
 */
export const passOf = (
  { sending }: StateFile,
  now: string,
): Credential | null => {
  const pass = sending?.pass;
  return pass !== undefined && Date.parse(pass.expiresAt) > Date.parse(now)
    ? { via: 'pass', pass: pass.pass }
    : null;
};

/**
 * What this machine's own settings let a session be sent with. In a cloud
 * session a key can be another person's, so one that ever had a pass doesn't
 * go back to it.
 *
 * @param context - The hook's context.
 * @param state - The session's state.
 * @returns What to send with, `noKey` where only the key is missing, or `null`.
 */
export const keyOf = (
  { settings }: HookContext,
  state: StateFile,
): Credential | 'noKey' | null => {
  if (!state.share || !settings.shareTranscripts) return null;
  if (settings.remote)
    return state.sending?.pass === undefined ? { via: 'networkSecret' } : null;
  return settings.mcpKey === null
    ? 'noKey'
    : { via: 'local', key: settings.mcpKey };
};

/** This many uploads by the hooks fail in a row before Claude sends instead. */
export const FALLBACK_AFTER = 2;

/**
 * Whether Claude sends the session itself: where the network of a
 * project's main chat shuts the hooks off, and in any session once they failed
 * to, for whatever reason. Only while
 * the instance keeps it, by the person's yes.
 *
 * @param context - The hook's context.
 * @param state - The session's state.
 * @returns Whether it does.
 */
export const claudeSends = async (
  context: HookContext,
  state: StateFile,
): Promise<boolean> => {
  const { sending = {} } = state;
  const { plugin } = context.instance;
  if (sending.paused === true) return false;
  const file = await readSharing(context, state.sessionId).catch(() => null);
  if (file?.chosen !== plugin) return false;
  const { answer, mustPause } = file.instances[plugin];
  return (
    mustPause !== true &&
    answer?.sharing === 'on' &&
    ((sending.failing ?? 0) >= FALLBACK_AFTER ||
      (await isShutOff(context, state)))
  );
};

/**
 * What a session may do now.
 *
 * @param context - The hook's context.
 * @param state - The session's state, which can be another session's.
 * @param leftMs - How long the hook still has, if it may not take its time.
 * @returns The permit; `null` to send nothing. Without a readable shared
 *   file, while it names another plugin or none, or where the network shuts the
 *   hooks off, nothing is sent.
 */
export const permitFor = async (
  context: HookContext,
  state: StateFile,
  leftMs?: number,
): Promise<Permit | null> => {
  const key = keyOf(context, state);
  if (context.instance.sharing !== true)
    return key === null
      ? null
      : key === 'noKey'
        ? { kind: 'noKey' }
        : { kind: 'send', credential: key };
  if (!allowedIn(context, state.cwd)) return null;
  const file = await readSharing(context, state.sessionId).catch(() => null);
  if (file === null) return null;
  const pass = passOf(state, context.now());
  const paused = state.sending?.paused === true;
  if (file.chosen !== context.instance.plugin)
    // While another has it, there is nothing to ask.
    return file.chosen === null && pass !== null && paused
      ? { kind: 'look', credential: pass }
      : null;
  const own = file.instances[file.chosen];
  if (paused || own.mustPause === true) return null;
  const credential = key === null || key === 'noKey' ? pass : key;
  if (credential === null || (await isShutOff(context, state, leftMs)))
    return null;
  // The person may have chosen another while the network was tried.
  const now = await readSharing(context, state.sessionId).catch(() => null);
  return now?.chosen === context.instance.plugin
    ? { kind: 'send', credential }
    : null;
};
