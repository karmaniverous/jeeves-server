/**
 * Waits for a turn's last reply to reach the log before the log is sent: Claude Code writes it asynchronously, and at a turn's end the reply can still be missing (seen in a Windows terminal), which would leave it unsent until the next turn. Reads one file.
 *
 * @packageDocumentation
 */

import { setTimeout as sleep } from 'node:timers/promises';

import { z } from 'zod';

import { parseJson } from '../json.js';
import { type LogLine, readLogTail } from './logTail.js';

/** How long the reply is waited for; without it, what is there is sent. */
export const REPLY_WAIT_MS = 3000;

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
 * A log's new lines, once they hold the turn's last reply.
 *
 * @param path - The log.
 * @param from - The byte offset to read from.
 * @param reply - The reply to wait for, if any.
 * @param until - When to stop waiting (milliseconds since the epoch).
 * @returns As {@link readLogTail}; after `until`, whatever is there.
 */
export const readTailWith = async (
  path: string,
  from: number,
  reply: string | undefined,
  until: number,
): Promise<LogLine[] | null> => {
  for (;;) {
    const lines = await readLogTail(path, from);
    if (
      reply === undefined ||
      lines === null ||
      holds(lines, reply) ||
      Date.now() + POLL_MS > until
    )
      return lines;
    await sleep(POLL_MS);
  }
};
