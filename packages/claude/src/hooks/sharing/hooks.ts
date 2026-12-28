/**
 * Asking the person before a transcript is saved (server spec 3.23, Designs 14 and 16). At a session's start each plugin puts its instance into the shared file and has Claude ask it; the last answer decides whether Claude puts the question, gives a notice or says nothing; `prompt.ts` and `stop.ts` see to what is still open then. Reads and writes the shared file.
 *
 * @packageDocumentation
 */

import type { SessionSharing } from '../../contracts/sessionSharing.js';
import type { HookContext, HookHandler } from '../context.js';
import { contextOutput } from '../output.js';
import { toolField, toolFlag } from '../toolInput.js';
import { settle } from '../transcripts/follow.js';
import { blockedHelp, takeAnswer } from '../transcripts/ticket.js';
import { answerOf } from './answer.js';
import { knownDisconnected, noteConnected } from './connected.js';
import { decide, type Outcome } from './decide.js';
import { beingChecked, changeSharing, readSharing } from './file.js';
import { attended } from './place.js';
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
  const asks = context.input.source !== 'compact';
  const file = await changeSharing(context, (before) => ({
    ...before,
    instances: {
      ...before.instances,
      [plugin]: {
        ...before.instances[plugin],
        ...entry,
        ...(asks ? { checking: true } : {}),
      },
    },
  }));
  const words = await sharingWords(context);
  const standing = standingText(own(context), context.input.session_id, words);
  // A resumed session follows what was changed elsewhere meanwhile.
  if (file === null || !asks) return [standing];
  // One that answered before was connected: a failed call says nothing new.
  const known =
    file.instances[plugin].answer !== undefined ||
    (await knownDisconnected(context.paths, plugin));
  return [standing, checkText(own(context), words, saysHow(context, known))];
};

/**
 * What Claude does next, as a text; in the first turn, the question only where
 * somebody is known to be there: elsewhere it waits for the end of the turn,
 * so that a run nobody watches finishes its work.
 *
 * @param context - The hook's context.
 * @param outcome - What the answers came to.
 * @param turned - A turn has ended.
 * @returns The text, or `null` for nothing.
 */
const nextText = async (
  context: HookContext,
  outcome: Outcome,
  turned: boolean,
): Promise<string | null> => {
  const there = attended(context.env);
  if (outcome.kind !== 'ask')
    return there === 'no' ? null : noticeText(outcome);
  return there === 'yes' || (there === 'unknown' && turned)
    ? askText(outcome, await sharingWords(context))
    : null;
};

/** `told` once the person chose, until something else is due. */
const CHOSEN = 'chosen';

/**
 * The shared file once the person chose: they know how it stands, so there is
 * no question and no notice due, on any instance.
 *
 * @param file - The shared file.
 * @returns It with that noted.
 */
const chosen = (file: SessionSharing): SessionSharing => ({
  ...file,
  asked: true,
  told: CHOSEN,
  instances: Object.fromEntries(
    Object.entries(file.instances).map(([plugin, instance]) => [
      plugin,
      instance.answer === undefined
        ? instance
        : { ...instance, answer: { ...instance.answer, tell: false } },
    ]),
  ),
});

/**
 * After a tool call: notes the instance's answer about this session. The
 * answer that completes a round of checks gives Claude the question or the
 * notice, but not to a call that passes on what the person chose, of which
 * there are more to come, nor to a subagent: what is still open then waits for
 * the turn's end. A ticket in the answer is traded for the session's pass.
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
  const { sharing, level, tell, ticket } = answer;
  const { input } = context;
  // Its `tell` is about the network that refuses the instance. Who has just
  // chosen to save this conversation has to know, though told before.
  if (toolFlag(input, 'blocked')) {
    const file = await readSharing(context);
    const chose = file?.told === CHOSEN && file.chosen === plugin;
    return input.agent_id === undefined && (tell || chose)
      ? contextOutput('PostToolUse', blockedHelp(context))
      : null;
  }
  const chose = toolField(input, 'set') !== undefined;
  // An earlier no may not have got to the session's state. Where it still
  // can't, the shared file says so.
  const settled = await settle(context, context).catch(() => false);
  let next: { outcome: Outcome; turned: boolean } | undefined;
  await changeSharing(context, (before) => {
    const file: SessionSharing = {
      ...before,
      instances: {
        ...before.instances,
        [plugin]: {
          ...before.instances[plugin],
          // Afresh: since the session began it may have got a pass.
          ...entry,
          checking: false,
          ...(settled ? {} : { mustPause: true }),
          answer: { sharing, level, tell },
        },
      },
    };
    if (chose) return chosen(file);
    if (input.agent_id !== undefined) return file;
    // Beside another's answer from before, this one may mean nothing.
    if (beingChecked(file).length > 0) return file;
    const outcome = decide(file);
    const told = JSON.stringify(outcome);
    if (outcome.kind === 'incomplete') return file;
    // Each `ask` needs its word that there is nothing to ask.
    if (told === before.told && !('byMachine' in outcome)) return file;
    next = { outcome, turned: file.turned };
    return { ...file, told };
  });
  const texts = [
    next === undefined
      ? null
      : await nextText(context, next.outcome, next.turned),
    await takeAnswer(context, sharing, ticket).catch(() => null),
  ].filter((text) => text !== null);
  return texts.length === 0
    ? null
    : contextOutput('PostToolUse', texts.join('\n\n'));
};
