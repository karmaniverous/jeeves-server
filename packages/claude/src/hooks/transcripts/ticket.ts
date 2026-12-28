/**
 * Trades the ticket of a `server_sharing` answer for the session's pass (server spec 3.23, Design 16), once the session is this instance's to have. The pass stays in the session's state file: it is never logged and never reaches Claude. Reads and writes the state file; sends one request.
 *
 * @packageDocumentation
 */

import { PASS_PATH, passSchema } from '../../contracts/pass.js';
import type { SharingState } from '../../contracts/sharing.js';
import type { Sending, StateFile } from '../../contracts/stateFile.js';
import type { HookContext } from '../context.js';
import { parseJson } from '../json.js';
import { changeSharing, markChecking, readSharing } from '../sharing/file.js';
import { checkText, sharingWords } from '../sharing/texts.js';
import { countFailure, readState, updateState } from '../state/store.js';
import { toolField, toolText } from '../toolInput.js';
import { follow, settle } from './follow.js';
import { FALLBACK_AFTER, keyOf, passOf } from './permit.js';

/** How long a trade may take: a person may be waiting for the hook. */
export const TRADE_TIMEOUT_MS = 5000;

/** How long a ticket can be traded. */
export const TICKET_MS = 10 * 60 * 1000;

/** Claude is asked for a new ticket this often at most. */
export const ASK_AGAIN_MS = 60 * 60 * 1000;

/** How a trade ended. */
type Trade =
  /** The pass. */
  | { pass: NonNullable<Sending['pass']> }
  /** The instance doesn't take the ticket (any more). */
  | 'refused'
  /** A proxy doesn't let the request through. */
  | 'blocked'
  /** Anything else: it can be tried again. */
  | { failed: number | string };

/**
 * Whether a proxy refused to open a connection to the instance. Node gives
 * the proxy's answer only in the text of an error's cause.
 *
 * @param error - What `fetch` threw.
 * @returns Whether it did.
 */
const proxyRefused = (error: unknown): boolean => {
  for (let at = error; at instanceof Error; at = at.cause)
    if (at.message.includes('Proxy response (403)')) return true;
  return false;
};

/** Whether a ticket can still be traded. */
const isFresh = (ticket: NonNullable<Sending['ticket']>, now: string) =>
  Date.parse(now) - Date.parse(ticket.at) < TICKET_MS;

/** Trades a ticket at the instance. */
const trade = async (
  { instance, settings, fetch }: HookContext,
  ticket: string,
): Promise<Trade> => {
  try {
    const response = await fetch(`${instance.publicUrl}${PASS_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ticket }),
      // A redirect is a failure: following it would carry the ticket elsewhere.
      redirect: 'manual',
      signal: AbortSignal.timeout(TRADE_TIMEOUT_MS),
    });
    const text = await response.text();
    if (response.status === 401) return 'refused';
    const pass = passSchema.safeParse(
      response.status === 200 ? parseJson(text) : undefined,
    );
    if (pass.success) return { pass: pass.data };
    return { failed: response.status === 200 ? 'invalid' : response.status };
  } catch (error) {
    // What a person can open is a cloud environment's network.
    return settings.remote && proxyRefused(error)
      ? 'blocked'
      : { failed: 'network' };
  }
};

/** The state after a trade that failed or not, at a time (ISO). */
const traded = (
  state: StateFile,
  ticket: string,
  outcome: Trade,
  now: string,
  hasKey: boolean,
): StateFile => {
  const { ticket: kept, ...rest } = state.sending ?? {};
  // Another answer may have brought a new one meanwhile.
  const other = kept !== undefined && kept.ticket !== ticket ? kept : undefined;
  if (typeof outcome === 'object' && 'failed' in outcome)
    return countFailure(state, outcome.failed, now);
  if (outcome === 'blocked') {
    const counted = countFailure(state, outcome, now);
    // Nothing will come through: Claude sends from now on.
    return {
      ...counted,
      sending: { ...counted.sending, failing: FALLBACK_AFTER },
    };
  }
  if (outcome === 'refused') {
    const without = { ...state, sending: { ...rest, ticket: other } };
    // One that is gone was traded by another hook meanwhile: nothing failed.
    return kept?.ticket === ticket && !hasKey
      ? countFailure(without, 401, now)
      : without;
  }
  return {
    ...state,
    // Parts of a line only go together from one person.
    sending: {
      ...rest,
      ticket: other,
      pass: outcome.pass,
      part: undefined,
      failing: undefined,
    },
  };
};

/**
 * Whether this session is this instance's to have.
 *
 * @param context - The hook's context.
 * @returns Whether the file the plugins share names it.
 */
const isChosen = async (context: HookContext): Promise<boolean> =>
  (await readSharing(context))?.chosen === context.instance.plugin;

/**
 * How a session is sent without a pass.
 *
 * @param context - The hook's context.
 * @param state - The session's state.
 * @returns `local` with a key of the person's own, `networkSecret` with a
 *   cloud environment's, `undefined` with none.
 */
const keyVia = (
  context: HookContext,
  state: StateFile,
): 'local' | 'networkSecret' | undefined => {
  const key = keyOf(context, state);
  if (key === null || key === 'noKey' || key.via === 'pass') return undefined;
  return key.via;
};

/**
 * Trades the session's ticket, if it has one that still can be, needs a pass,
 * and is this instance's to have.
 *
 * @param context - The hook's context.
 */
export const tradeTicket = async (context: HookContext): Promise<void> => {
  const before = await readState(context.paths.file);
  const ticket = before?.sending?.ticket;
  if (
    before === null ||
    ticket === undefined ||
    // Claude sends a project's main chat itself, which needs no pass.
    before.sending?.mainChat !== undefined ||
    // A key of the person's own needs no pass.
    keyVia(context, before) === 'local' ||
    !isFresh(ticket, context.now()) ||
    !(await isChosen(context))
  )
    return;
  const outcome = await trade(context, ticket.ticket);
  // Where a key sends the log, the pass can wait.
  const hasKey = keyVia(context, before) !== undefined;
  if (typeof outcome === 'object' && 'failed' in outcome && hasKey) return;
  const now = context.now();
  await updateState(
    context.paths,
    context.session,
    (state) => traded(state, ticket.ticket, outcome, now, hasKey),
    now,
  );
};

/**
 * After the instance answered about this session: follows the answer, and
 * trades its ticket where a pass is what the session sends with.
 *
 * @param context - The hook's context.
 * @param sharing - What it said.
 * @param ticket - The ticket it gave.
 */
export const takeAnswer = async (
  context: HookContext,
  sharing: SharingState,
  ticket: string | undefined,
): Promise<void> => {
  const { input } = context;
  const project = toolText(input, 'project');
  await follow(context, context, sharing, {
    ...(ticket !== undefined && { ticket: { ticket, at: context.now() } }),
    // What `server_transcript` has to name as well.
    ...(project !== '' && { project }),
    // The person has just chosen: where Claude couldn't send, it tries afresh.
    ...(toolField(input, 'set') !== undefined && { outbox: undefined }),
  });
  if (ticket !== undefined) await tradeTicket(context);
};

/**
 * At a message of the person: trades a ticket that waited for the other
 * instances' answers; and where the session is saved here but has nothing to
 * send with, because its pass ran out or was refused, has Claude ask the
 * instance again, whose answer brings a ticket.
 *
 * @param context - The hook's context.
 * @returns What to tell Claude, if anything.
 */
export const promptTicket = async (
  context: HookContext,
): Promise<string | null> => {
  await settle(context, context);
  await tradeTicket(context);
  const state = await readState(context.paths.file);
  const now = context.now();
  if (
    state === null ||
    passOf(state, now) !== null ||
    // It needs none.
    state.sending?.mainChat !== undefined ||
    // It couldn't be traded just now, and a new one would fare no better.
    (state.sending?.ticket !== undefined &&
      isFresh(state.sending.ticket, now)) ||
    keyVia(context, state) !== undefined
  )
    return null;
  const { plugin, displayName: name } = context.instance;
  const file = await readSharing(context);
  if (file?.chosen !== plugin || file.instances[plugin].checking === true)
    return null;
  const update = await updateState(
    context.paths,
    context.session,
    (before) => {
      const { askedAt } = before.sending ?? {};
      return askedAt !== undefined &&
        Date.parse(now) - Date.parse(askedAt) < ASK_AGAIN_MS
        ? null
        : { ...before, sending: { ...before.sending, askedAt: now } };
    },
    now,
  );
  if (update?.changed !== true) return null;
  await changeSharing(context, (before) =>
    markChecking(before, [plugin], true),
  );
  return checkText({ plugin, name }, await sharingWords(context), false);
};
