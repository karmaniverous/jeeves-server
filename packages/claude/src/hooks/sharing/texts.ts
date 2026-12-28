/**
 * What the hooks tell Claude about saving the conversation (server spec 3.23, Design 14 and 16): the check to make, the question to put, and the notice where there is nothing to choose. The words are in `content/hooks/sharing*.md`. Asks Git for the project's name.
 *
 * @packageDocumentation
 */

import { SHARING_TOOL } from '../../contracts/sharing.js';
import { type HookContext, startedIn, stateNameContext } from '../context.js';
import { fill } from '../text.js';
import { toolMention } from '../toolNames.js';
import type { Named, Outcome } from './decide.js';
import { attended, inClaudeProject, projectName } from './place.js';

/** What the texts of one session name. */
export interface SharingWords {
  /** `project` in a claude.ai project, whose answer holds for all of it. */
  level: 'session' | 'project';
  /** The inputs that say which session, and of which project, is meant. */
  args: string;
  /** How to name an instance's `server_sharing`. */
  tool: (instance: Named) => string;
}

/**
 * What the texts of this session name.
 *
 * @param context - The hook's context.
 * @returns The words.
 */
export const sharingWords = async (
  context: HookContext,
): Promise<SharingWords> => {
  const session = context.input.session_id;
  const names = await stateNameContext(context);
  const inProject = inClaudeProject(context.env);
  const project = inProject
    ? null
    : await projectName(await startedIn(context), context.settings.remote);
  const args = inProject
    ? fill('sharingArgsClaude', { session })
    : project === null
      ? fill('sharingArgs', { session })
      : fill('sharingArgsNamed', { session, project });
  return {
    level: inProject ? 'project' : 'session',
    args:
      attended(context.env) === 'no'
        ? fill('sharingArgsUnattended', { args })
        : args,
    tool: ({ plugin, name }) =>
      toolMention(
        SHARING_TOOL,
        // Another instance's connector may go by another name.
        plugin === names.plugin
          ? names
          : { ...names, plugin, ownNameSeen: false },
        name,
      ),
  };
};

/**
 * The check Claude has to make on an instance.
 *
 * @param at - The instance.
 * @param words - What the texts name.
 * @param connect - Tell the person how to connect it, when it isn't.
 * @returns The text.
 */
export const checkText = (
  at: Named,
  { args, tool }: SharingWords,
  connect: boolean,
): string =>
  [
    fill('sharingCheck', { name: at.name, tool: tool(at), args }),
    connect
      ? fill('sharingNotConnected', { name: at.name })
      : fill('sharingNoTool', {}),
  ].join('\n\n');

/**
 * How the setting is changed, and what a session started from this one needs.
 *
 * @param at - The instance.
 * @param session - The session's id.
 * @param words - What the texts name.
 * @returns The text.
 */
export const standingText = (
  at: Named,
  session: string,
  { level, args, tool }: SharingWords,
): string =>
  fill('sharing', { name: at.name, tool: tool(at), args, level, session });

/**
 * The question to put to the person.
 *
 * @param outcome - What they can choose from.
 * @param words - What the texts name.
 * @returns The text.
 */
export const askText = (
  { choices, first }: Extract<Outcome, { kind: 'ask' }>,
  { level, args, tool }: SharingWords,
): string =>
  choices.length === 1
    ? fill('sharingAsk', {
        name: choices[0].name,
        tool: tool(choices[0]),
        level,
        args,
      })
    : fill('sharingAskMany', {
        level,
        args,
        choices: choices
          .map((choice, i) =>
            fill(first && i === 0 ? 'sharingChoiceDefault' : 'sharingChoice', {
              name: choice.name,
              tool: tool(choice),
            }),
          )
          .join('\n'),
      });

/**
 * What Claude is told where there is nothing to choose: the notice to give, or
 * that this machine's own setting has settled it, since the instance itself
 * answered that nobody has chosen.
 *
 * @param outcome - What the answers came to.
 * @returns The text, or `null` when there is none, or the person knows.
 */
export const noticeText = (outcome: Outcome): string | null => {
  if (outcome.kind === 'saved' && outcome.byMachine === true)
    return fill('sharingByMachine', { name: outcome.at.name });
  if (!('tell' in outcome) || !outcome.tell) return null;
  if (outcome.kind === 'saved')
    return fill('sharingOn', { name: outcome.at.name });
  const names = outcome.at.map(({ name }) => name).join(', ');
  return fill(outcome.kind === 'off' ? 'sharingOff' : 'sharingDenied', {
    names,
  });
};
