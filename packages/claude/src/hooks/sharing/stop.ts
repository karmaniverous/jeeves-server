/**
 * The `Stop` hook that makes sure the person is asked before a transcript is saved (server spec 3.23, Designs 14 and 16), and, once they said yes, that Claude sends what the hooks don't (Design 19). It runs beside the hook that sends, and before Claude's turn ends. Reads and writes the shared file.
 *
 * @packageDocumentation
 */

import type { SessionSharing } from '../../contracts/sessionSharing.js';
import type { HookContext, HookHandler } from '../context.js';
import { holdOutput, type HookOutput } from '../output.js';
import { fill } from '../text.js';
import { outboxHold } from '../transcripts/outbox.js';
import { knownDisconnected, noteConnected } from './connected.js';
import { decide, type Outcome } from './decide.js';
import {
  beingChecked,
  changeSharing,
  markChecking,
  readSharing,
} from './file.js';
import { attended } from './place.js';
import { mayShare, saysHow } from './session.js';
import { askText, checkText, noticeText, sharingWords } from './texts.js';

/** What Claude still has to do before its turn ends. */
type Hold = Exclude<Outcome, { kind: 'wait' }>;

/**
 * The instances in the shared file that are known not to answer here.
 *
 * @param context - The hook's context.
 * @param file - The shared file.
 * @returns Their plugins.
 */
const silentInstances = async (
  context: HookContext,
  { instances }: SessionSharing,
): Promise<ReadonlySet<string>> => {
  const silent = new Set<string>();
  for (const plugin of Object.keys(instances))
    if (await knownDisconnected(context.paths, plugin)) silent.add(plugin);
  return silent;
};

/**
 * What keeps Claude from ending its turn, as an output.
 *
 * @param context - The hook's context.
 * @param hold - The checks, the question or the notice still to come, if any.
 * @returns The output, if any.
 */
const holdFor = async (
  context: HookContext,
  hold: Hold | undefined,
): Promise<HookOutput | null> => {
  if (hold === undefined) return null;
  const words = await sharingWords(context);
  const text =
    hold.kind === 'incomplete'
      ? hold.missing
          .map((at) => checkText(at, words, saysHow(context, false)))
          .join('\n\n')
      : hold.kind === 'ask'
        ? `${fill('sharingOpen', {})}\n\n${askText(hold, words)}`
        : noticeText(hold);
  return text === null ? null : holdOutput(text);
};

/**
 * At the end of a turn: keeps Claude from ending it before it has asked every
 * instance, and then before it has put a question or given a notice that is
 * due. Once each, so that it can't go round in circles, and never where nobody
 * is there. After that an instance that hasn't answered is left out. With
 * nothing of that due, Claude sends what the hooks don't.
 *
 * @param context - The hook's context.
 * @returns What Claude has to do first, or nothing.
 */
export const stopSharingHook: HookHandler = async (context) => {
  const started = await readSharing(context);
  if (started === null || !(await mayShare(context))) return null;
  const quiet = await silentInstances(context, started);
  const somebody = attended(context.env) !== 'no';
  const stop = `${context.input.prompt_id ?? ''} ${String(context.input.stop_hook_active ?? false)}`;
  let hold: Hold | undefined;
  let left: string[] = [];
  await changeSharing(context, (before) => {
    // Another plugin's hook, or another copy's, already saw to this end.
    if (before.held.some((held) => held.stop === stop)) return null;
    const holds = (step: SessionSharing['held'][number]['step']) =>
      somebody && !before.held.some((held) => held.step === step);
    const now = decide(before);
    const missing = now.kind === 'incomplete' ? now.missing : [];
    const speaking = missing.filter(({ plugin }) => !quiet.has(plugin));
    if (speaking.length > 0 && holds('check')) {
      hold = { kind: 'incomplete', missing: speaking };
      return { ...before, held: [...before.held, { step: 'check', stop }] };
    }
    const checked = beingChecked(before);
    left = checked.filter(
      (plugin) =>
        before.instances[plugin].answer === undefined && !quiet.has(plugin),
    );
    const file = { ...markChecking(before, checked, false), turned: true };
    const outcome = decide(file);
    const told = JSON.stringify(outcome);
    // Brought up again, but a check without an answer kept the question back.
    const owed = file.askedAgain && file.told === '';
    const due =
      outcome.kind === 'ask'
        ? owed || !file.asked
        : 'tell' in outcome && outcome.tell && told !== file.told;
    const step =
      outcome.kind !== 'ask' ? 'notice' : owed ? 'again' : 'question';
    if (outcome.kind === 'wait' || !due || !holds(step))
      return before.turned && checked.length === 0 ? null : file;
    hold = outcome;
    return { ...file, told, held: [...file.held, { step, stop }] };
  });
  // Nobody there: Claude may have had no reason to ask.
  if (somebody)
    for (const plugin of left)
      await noteConnected(context.paths, plugin, false);
  return (await holdFor(context, hold)) ?? outboxHold(context);
};
