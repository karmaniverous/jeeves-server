/**
 * Waits for a turn's last reply to reach the log before the log is sent: Claude Code writes it asynchronously, and at a turn's end the reply can still be missing (seen in a Windows terminal), which would leave it unsent until the next turn. Reads the state and the log.
 *
 * @packageDocumentation
 */

import { setTimeout as sleep } from 'node:timers/promises';

import { z } from 'zod';

import type { HookContext } from '../context.js';
import { parseJson } from '../json.js';
import { readState } from '../state/store.js';
import { type LogLine, readLogTail } from './logTail.js';
import { logPathOf } from './ownLog.js';
import { keyOf, passOf } from './permit.js';
import { mainLog } from './shipState.js';

/** How long the reply is waited for; without it, what is there is sent. */
const REPLY_WAIT_MS = 3000;

/** How often the log is read again meanwhile. */
const POLL_MS = 100;

/** What a row of Claude's holds. */
const replyRowSchema = z.looseObject({
  type: z.literal('assistant'),
  message: z.looseObject({
    content: z.array(z.looseObject({ text: z.string().optional() })),
  }),
});

/**
 * Whether the lines hold a reply's end: Claude Code gives each part of a
 * message a row of its own, so the last row may hold only the last part.
 *
 * @param lines - The log's lines.
 * @param reply - The reply's text.
 * @returns Whether they do.
 */
const holds = (lines: readonly LogLine[], reply: string): boolean =>
  lines.some(({ text }) => {
    const row = replyRowSchema.safeParse(parseJson(text));
    return (
      row.success &&
      row.data.message.content.some((part) => {
        const said = part.text?.trim() ?? '';
        return said !== '' && reply.trim().endsWith(said);
      })
    );
  });

/**
 * Waits until the session's log holds the turn's last reply, where the session
 * may be sent: afterwards the log is read, and whether it may go asked, anew.
 *
 * @param context - The hook's context.
 * @param byClaude - Claude sends it, which needs no key or pass.
 */
export const awaitReply = async (
  context: HookContext,
  byClaude = false,
): Promise<void> => {
  const reply = context.input.last_assistant_message;
  const path = logPathOf(context);
  const state = await readState(context.paths.file);
  const key = state === null ? null : keyOf(context, state);
  if (
    reply === undefined ||
    path === undefined ||
    // The log the plugin writes itself has only what its own hooks saw.
    path !== context.input.transcript_path ||
    state === null ||
    state.sending?.paused === true ||
    // Whose session it is can still be open: the hook that settles it runs
    // beside this one.
    (!byClaude &&
      (key === null || key === 'noKey') &&
      passOf(state, context.now()) === null)
  )
    return;
  const from = mainLog(state)?.acked ?? 0;
  const until = Date.now() + REPLY_WAIT_MS;
  while (Date.now() < until) {
    const lines = await readLogTail(path, from);
    if (lines === null || holds(lines, reply)) return;
    await sleep(POLL_MS);
  }
};
