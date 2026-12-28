/**
 * What the hooks about saving the conversation have in common (server spec 3.23, Design 14): whether this session is asked about at all and how its instance stands in the shared file. Reads the state file.
 *
 * @packageDocumentation
 */

import type { SharingInstance } from '../../contracts/sessionSharing.js';
import { type HookContext, startedIn } from '../context.js';
import { readState } from '../state/store.js';
import { isListedProject } from '../transcripts/gate.js';
import type { Named } from './decide.js';
import { attended } from './place.js';

/**
 * Whether anything of a session may leave this machine: the server has the
 * tool, sharing isn't switched off here, and the folder is one of those
 * listed, where any are.
 *
 * @param context - The hook's context.
 * @param cwd - The folder the session started in.
 * @returns Whether it may.
 */
export const allowedIn = (
  { instance, settings }: HookContext,
  cwd: string,
): boolean =>
  instance.sharing === true &&
  !settings.sharingOff &&
  (settings.transcriptProjects.length === 0 ||
    isListedProject(cwd, settings.transcriptProjects));

/**
 * Whether anything of this session may leave this machine.
 *
 * @param context - The hook's context.
 * @returns Whether to ask.
 */
export const mayShare = async (context: HookContext): Promise<boolean> =>
  allowedIn(context, await startedIn(context));

/**
 * This instance in the shared file, before it has answered.
 *
 * @param context - The hook's context.
 * @returns Its entry.
 */
export const entryOf = async (
  context: HookContext,
): Promise<SharingInstance> => {
  const { remote, mcpKey } = context.settings;
  const state = await readState(context.paths.file);
  return {
    name: context.instance.displayName,
    // The setting alone sends nothing without a key, nor where it came after
    // the session began, nor in a cloud session that had a pass (`keyOf`): the
    // person is asked.
    always:
      state?.share !== false &&
      (remote ? state?.sending?.pass === undefined : mcpKey !== null) &&
      context.session.decideShare(await startedIn(context)),
  };
};

/** This plugin's instance. */
export const own = ({ instance }: HookContext): Named => ({
  plugin: instance.plugin,
  name: instance.displayName,
});

/**
 * Has Claude tell the person how to connect: on their own computer, when
 * they are there, and not when it was said this week. On claude.ai the connector asks by itself.
 *
 * @param context - The hook's context.
 * @param known - The instance is known not to answer.
 * @returns Whether to.
 */
export const saysHow = (
  { settings, env }: HookContext,
  known: boolean,
): boolean => !settings.remote && !known && attended(env) !== 'no';
