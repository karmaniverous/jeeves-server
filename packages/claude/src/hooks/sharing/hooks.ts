/**
 * Asking the person before a transcript is saved (server spec 3.23, Designs 14 and 16). At a session's start each plugin puts its instance into the shared file and has Claude ask it; the last answer decides whether Claude puts the question, gives a notice or says nothing; and an unanswered question comes up once more at a later message. Reads and writes the shared file.
 *
 * @packageDocumentation
 */

import type { SessionSharing } from '../../contracts/sessionSharing.js';
import type { HookContext, HookHandler } from '../context.js';
import { contextOutput } from '../output.js';
import { fill } from '../text.js';
import { toolField } from '../toolInput.js';
import { answerOf } from './answer.js';
import { knownDisconnected, noteConnected } from './connected.js';
import { decide, type Outcome } from './decide.js';
import { changeSharing, readSharing } from './file.js';
import { attended, inClaudeProject } from './place.js';
import { entryOf, mayShare, own, saysHow } from './session.js';
import {
  askText,
  checkText,
  noticeText,
  sharingWords,
  standingText,
} from './texts.js';

/**
 * Takes an instance out of the shared file, if it is there.
 *
 * @param context - The hook's context.
 * @param plugin - The instance's plugin.
 */
const dropInstance = async (
  context: HookContext,
  plugin: string,
): Promise<void> => {
  const there = await readSharing(context);
  if (there === null || !Object.hasOwn(there.instances, plugin)) return;
  await changeSharing(context, (file) => {
    const { [plugin]: _gone, ...instances } = file.instances;
    return { ...file, instances };
  });
};

/**
 * The start of a session: puts the instance into the shared file, and has
 * Claude ask it about this session, except after a compaction.
 *
 * @param context - The hook's context.
 * @returns What to add to Claude's context, if anything.
 */
export const startSharing = async (context: HookContext): Promise<string[]> => {
  const { plugin } = own(context);
  if (!(await mayShare(context))) {
    // Switched off since the session began: no longer one to choose.
    await dropInstance(context, plugin);
    return [];
  }
  const entry = await entryOf(context);
  const file = await changeSharing(context, (before) => ({
    ...before,
    instances: {
      ...before.instances,
      [plugin]: { ...before.instances[plugin], ...entry },
    },
  }));
  const words = await sharingWords(context);
  const standing = standingText(own(context), context.input.session_id, words);
  // A resumed session follows what was changed elsewhere meanwhile.
  if (file === null || context.input.source === 'compact') return [standing];
  const known = await knownDisconnected(context.paths, plugin);
  return [standing, checkText(own(context), words, saysHow(context, known))];
};

/**
 * What Claude does next, as a text; the question only where somebody is known
 * to be there: elsewhere it waits for the end of the turn, so that a run
 * nobody watches finishes its work.
 *
 * @param context - The hook's context.
 * @param outcome - What the answers came to.
 * @returns The text, or `null` for nothing.
 */
const nextText = async (
  context: HookContext,
  outcome: Outcome,
): Promise<string | null> => {
  const there = attended(context.env);
  if (outcome.kind !== 'ask')
    return there === 'no' ? null : noticeText(outcome);
  return there === 'yes' ? askText(outcome, await sharingWords(context)) : null;
};

/**
 * After a tool call: notes the instance's answer about this session. The
 * answer that completes them gives Claude the question or the notice, but not
 * to a call that passes on what the person chose, of which there are more to
 * come, nor to a subagent: what is still open then waits for the turn's end.
 *
 * @param context - The hook's context.
 * @returns What to tell Claude, if anything.
 */
export const noteAnswer: HookHandler = async (context) => {
  const { plugin } = own(context);
  const answer = answerOf(context.input, context.instance.publicUrl);
  if (answer === null || !(await mayShare(context))) return null;
  const entry = await entryOf(context);
  await noteConnected(context.paths, plugin, true);
  const { sharing, level } = answer;
  const chose = toolField(context.input, 'set') !== undefined;
  // What they just chose, they know.
  const tell = answer.tell && !chose;
  const silent = chose || context.input.agent_id !== undefined;
  let next: Outcome | undefined;
  await changeSharing(context, (before) => {
    const file: SessionSharing = {
      ...before,
      instances: {
        ...before.instances,
        [plugin]: {
          ...entry,
          ...before.instances[plugin],
          answer: { sharing, level, tell },
        },
      },
    };
    if (silent) return { ...file, asked: file.asked || chose };
    const outcome = decide(file);
    const told = JSON.stringify(outcome);
    if (told === before.told || outcome.kind === 'incomplete') return file;
    next = outcome;
    return { ...file, told };
  });
  const text = next === undefined ? null : await nextText(context, next);
  return text === null ? null : contextOutput('PostToolUse', text);
};

/** What an instance said last. */
const saidLast = ({ instances }: SessionSharing, plugin: string) =>
  Object.hasOwn(instances, plugin)
    ? instances[plugin].answer?.sharing
    : undefined;

/** A message that a person wrote: not an event, nor another session's. */
const isFromPerson = (prompt: string): boolean =>
  !/<(?:task-notification>|agent-message from=|relay from=)/.test(prompt) &&
  (!/<wake\b/.test(prompt) || /<message\b[^>]*\bfrom="human"/.test(prompt));

/**
 * At a later message of the person: brings an unanswered question up once
 * more, and asks the instance again where the answer can come from elsewhere:
 * the session that started this one, or another one of the claude.ai project.
 *
 * @param context - The hook's context.
 * @returns What to tell Claude, if anything.
 */
export const promptSharing = async (
  context: HookContext,
): Promise<string | null> => {
  if (!isFromPerson(context.input.prompt ?? '') || !(await mayShare(context)))
    return null;
  const file = await readSharing(context);
  if (file === null || !file.turned || attended(context.env) === 'no')
    return null;
  const outcome = decide(file);
  const elsewhere =
    outcome.kind === 'wait' ||
    (outcome.kind === 'ask' && file.askedAgain && inClaudeProject(context.env));
  if (elsewhere)
    return saidLast(file, context.instance.plugin) === outcome.kind
      ? checkText(own(context), await sharingWords(context), false)
      : null;
  if (outcome.kind !== 'ask') return null;
  const changed = await changeSharing(context, (before) =>
    before.askedAgain ? null : { ...before, askedAgain: true },
  );
  return changed === null
    ? null
    : `${fill('sharingAskAgain', {})}\n\n${askText(outcome, await sharingWords(context))}`;
};
