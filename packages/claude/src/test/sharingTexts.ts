/**
 * What the hooks should tell Claude about saving the conversation, filled in from the templates for the session of `sharingSession.ts`. Test support only.
 *
 * @packageDocumentation
 */

import { TEMPLATES } from '../hooks/text.js';
import { filled } from './filled.js';
import { SESSION_ID } from './hookInputs.js';
import { type Instance, sharingTool } from './sharingSession.js';

/** How a text names an instance's `server_sharing`. */
export const mention = (at: Instance): string => `\`${sharingTool(at)}\``;
/** The inputs a text names on a person's computer, in a folder without a repository. */
export const ARGS = filled(TEMPLATES.sharingArgsNamed, {
  session: SESSION_ID,
  project: '/home/ann/work',
});
/** The same in a run nobody watches. */
export const UNATTENDED = filled(TEMPLATES.sharingArgsUnattended, {
  args: ARGS,
});
/** What to do when the instance isn't connected: tell the person how. */
export const CONNECT = (at: Instance): string =>
  filled(TEMPLATES.sharingNotConnected, { name: at.displayName });
/** What to do when it isn't: nothing. */
export const QUIETLY = filled(TEMPLATES.sharingNoTool);

/** The check on an instance. */
export const check = (
  at: Instance,
  otherwise = CONNECT(at),
  args = ARGS,
): string =>
  `${filled(TEMPLATES.sharingCheck, {
    name: at.displayName,
    tool: mention(at),
    args,
  })}\n\n${otherwise}`;

/** How the setting is changed. */
export const standing = (
  at: Instance,
  args = ARGS,
  level = 'session',
): string =>
  filled(TEMPLATES.sharing, {
    name: at.displayName,
    tool: mention(at),
    args,
    level,
    session: SESSION_ID,
  });

/** The question for one instance. */
export const askOne = (at: Instance, args = ARGS, level = 'session'): string =>
  filled(TEMPLATES.sharingAsk, {
    name: at.displayName,
    tool: mention(at),
    args,
    level,
  });

/** One instance among several to choose from. */
export const choice = (at: Instance, first = false): string =>
  filled(first ? TEMPLATES.sharingChoiceDefault : TEMPLATES.sharingChoice, {
    name: at.displayName,
    tool: mention(at),
  });

/** The question for several. */
export const askMany = (...choices: string[]): string =>
  filled(TEMPLATES.sharingAskMany, {
    level: 'session',
    args: ARGS,
    choices: choices.join('\n'),
  });

/** What holds the end of a turn for a question. */
export const openQuestion = (question: string): string =>
  `${filled(TEMPLATES.sharingOpen)}\n\n${question}`;

/** The checks before a question comes up once more. */
export const askedAgain = (...checks: string[]): string =>
  [filled(TEMPLATES.sharingAskAgain), ...checks].join('\n\n');
