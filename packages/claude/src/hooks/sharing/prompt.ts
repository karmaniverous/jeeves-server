/**
 * What a later message of the person brings up about saving the conversation (server spec 3.23, Designs 14 and 16): a question still open, once more, and checks where the answer can come from another session. Reads and writes the shared file.
 *
 * @packageDocumentation
 */

import type { HookContext } from '../context.js';
import { fill } from '../text.js';
import { decide, type Named } from './decide.js';
import {
  beingChecked,
  changeSharing,
  markChecking,
  readSharing,
} from './file.js';
import { attended, inClaudeProject } from './place.js';
import { mayShare } from './session.js';
import { checkText, sharingWords } from './texts.js';

/** A message that a person wrote: not an event, nor another session's. */
export const isFromPerson = (prompt: string): boolean =>
  !/<(?:task-notification>|agent-message from=|relay from=)/.test(prompt) &&
  (!/<wake\b/.test(prompt) || /<message\b[^>]*\bfrom="human"/.test(prompt));

/**
 * At a later message of the person: brings an unanswered question up once
 * more; has Claude ask the instances, once more, where none has answered yet;
 * and has it ask them again where the answer can come from elsewhere: the
 * session that started this one, or another one of the claude.ai project. One
 * plugin's hook speaks for all.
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
  let checks: Named[] = [];
  let lead: string[] = [];
  await changeSharing(context, (before) => {
    // The session has just begun.
    if (!before.turned) return null;
    const outcome = decide(before);
    const again = outcome.kind === 'ask' && !before.askedAgain;
    // Claude didn't make the check in the turns before.
    const unasked =
      before.checkedAgain !== true &&
      Object.values(before.instances).every(
        ({ answer }) => answer === undefined,
      );
    // An answer that leaves it open then brings the question again.
    const file = again
      ? { ...before, askedAgain: true, told: '' }
      : unasked
        ? { ...before, checkedAgain: true }
        : before;
    // Asked already: by another plugin's hook, or as the session was resumed.
    if (beingChecked(before).length > 0) {
      if (!again) return null;
      lead = [fill('sharingAnswered', {})];
      return file;
    }
    const elsewhere =
      outcome.kind === 'wait' ||
      (outcome.kind === 'ask' && inClaudeProject(context.env));
    if (!again && !unasked && !elsewhere) return null;
    lead = again ? [fill('sharingAskAgain', {})] : [];
    checks = Object.entries(before.instances).flatMap(
      ([plugin, { name, answer }]) =>
        answer === undefined && !unasked ? [] : [{ plugin, name }],
    );
    return markChecking(
      file,
      checks.map(({ plugin }) => plugin),
      true,
    );
  });
  if (lead.length + checks.length === 0) return null;
  const words = await sharingWords(context);
  return [...lead, ...checks.map((at) => checkText(at, words, false))].join(
    '\n\n',
  );
};
