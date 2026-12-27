/**
 * What a later message of the person brings up about saving the conversation (server spec 3.23, Designs 14 and 16): a question still open, once more, and checks where the answer can come from another session. Reads and writes the shared file.
 *
 * @packageDocumentation
 */

import type { HookContext } from '../context.js';
import { fill } from '../text.js';
import { decide, type Named, type Outcome } from './decide.js';
import {
  beingChecked,
  changeSharing,
  markChecking,
  readSharing,
} from './file.js';
import { attended, inClaudeProject } from './place.js';
import { mayShare } from './session.js';
import {
  askText,
  checkText,
  type SharingWords,
  sharingWords,
} from './texts.js';

/** What is brought up: the question, or checks alone. */
type Brought =
  { ask: Extract<Outcome, { kind: 'ask' }> } | { ask: null; checks: Named[] };

/** A message that a person wrote: not an event, nor another session's. */
const isFromPerson = (prompt: string): boolean =>
  !/<(?:task-notification>|agent-message from=|relay from=)/.test(prompt) &&
  (!/<wake\b/.test(prompt) || /<message\b[^>]*\bfrom="human"/.test(prompt));

/**
 * At a later message of the person: brings an unanswered question up once
 * more, and has Claude ask the instances again where the answer can come from
 * elsewhere: the session that started this one, or another one of the
 * claude.ai project. One plugin's hook speaks for all.
 *
 * @param context - The hook's context.
 * @returns What to tell Claude, if anything.
 */
export const promptSharing = async (
  context: HookContext,
): Promise<string | null> => {
  if (
    !isFromPerson(context.input.prompt ?? '') ||
    attended(context.env) === 'no' ||
    !(await mayShare(context)) ||
    (await readSharing(context)) === null
  )
    return null;
  let brought: Brought | undefined;
  await changeSharing(context, (before) => {
    // Another plugin's hook already spoke, or the session has just begun.
    if (!before.turned || beingChecked(before).length > 0) return null;
    const outcome = decide(before);
    if (outcome.kind === 'ask' && !before.askedAgain) {
      brought = { ask: outcome };
      return markChecking(
        // An answer that leaves it open brings the question again.
        { ...before, askedAgain: true, told: '' },
        outcome.choices.map(({ plugin }) => plugin),
        true,
      );
    }
    if (
      outcome.kind !== 'wait' &&
      !(outcome.kind === 'ask' && inClaudeProject(context.env))
    )
      return null;
    const checks = Object.entries(before.instances).flatMap(
      ([plugin, { name, answer }]) =>
        answer === undefined ? [] : [{ plugin, name }],
    );
    brought = { ask: null, checks };
    return markChecking(
      before,
      checks.map(({ plugin }) => plugin),
      true,
    );
  });
  return brought === undefined
    ? null
    : broughtText(brought, await sharingWords(context));
};

/**
 * What is brought up, as a text.
 *
 * @param brought - The question, or the checks.
 * @param words - What the texts name.
 * @returns The text.
 */
const broughtText = (brought: Brought, words: SharingWords): string =>
  brought.ask === null
    ? brought.checks.map((at) => checkText(at, words, false)).join('\n\n')
    : `${fill('sharingAskAgain', {})}\n\n${askText(brought.ask, words)}`;
