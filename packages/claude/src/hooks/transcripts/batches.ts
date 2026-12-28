/**
 * Puts the conversation into the calls Claude makes with it, where it sends it itself (server spec 3.23, Design 19). Claude writes every word of them out again, so they hold who said what and when, and nothing more. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { isoMillisSchema, utf8Bytes } from '../../contracts/common.js';
import type { BatchMessage } from '../../contracts/transcriptBatch.js';
import { parseJson } from '../json.js';
import { fill } from '../text.js';
import { fragments, jsonBytes } from './chunks.js';
import type { LogLine } from './logTail.js';
import { spokenWith } from './projectRows.js';

/** The messages of a call stay below this, which leaves room for what else it says. `Read` cuts a file at 25,000 tokens, and a token is a byte at least, so it gives the file whole whatever it says. */
export const MAX_FILE_BYTES = 22_000;

/** A message's text takes at most this many bytes; of a longer one the rest is left out, with a word that it was. */
export const MAX_TEXT_BYTES = 20_000;

/** At most this many calls at the end of one turn; the rest waits for the next. */
export const MAX_FILES = 2;

/** A row of a log, as far as it is needed here. */
const rowSchema = z.looseObject({
  uuid: z.uuid(),
  timestamp: isoMillisSchema,
  type: z.enum(['user', 'assistant']),
  origin: z.looseObject({ kind: z.string() }).optional(),
  message: z.looseObject({
    content: z.union([z.string(), z.array(z.looseObject({}))]),
  }),
});

/** Such a row. */
type Row = z.infer<typeof rowSchema>;

/** Messages for one call, with where they end in the log. */
export interface Batch {
  messages: BatchMessage[];
  end: number;
}

/** Who said it. */
const fromOf = ({ type, origin }: Row): BatchMessage['from'] =>
  type === 'assistant'
    ? 'claude'
    : origin === undefined
      ? 'unknown'
      : origin.kind === 'human'
        ? 'user'
        : 'other';

/** The text, without the end of one that is too long. */
const shortened = (text: string): string => {
  if (jsonBytes(text) <= MAX_TEXT_BYTES) return text;
  const [kept] = fragments(text, MAX_TEXT_BYTES);
  const count = String(text.length - kept.length);
  return `${kept}\n\n${fill('sharingOutboxCut', { count })}`;
};

/** What a block of a message says: text, what Claude says with a tool, or the answer to that. */
const blockText = (block: Record<string, unknown>): string => {
  const { text, name, input, content } = block;
  if (typeof text === 'string') return text;
  if (typeof name === 'string')
    return spokenWith(name, input) ?? JSON.stringify(input ?? {});
  return contentText(content);
};

/** What a message says. */
const contentText = (content: unknown): string =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content
          .map((block) => blockText(block as Record<string, unknown>))
          .filter((text) => text !== '')
          .join('\n\n')
      : '';

/** A line's message; none where it isn't a row Claude Code or the plugin writes, or says nothing in words. */
const messageOf = (line: LogLine): BatchMessage | null => {
  const read = rowSchema.safeParse(parseJson(line.text));
  if (!read.success) return null;
  const { uuid, timestamp, message } = read.data;
  const text = contentText(message.content);
  return text.trim() === ''
    ? null
    : {
        id: uuid,
        at: timestamp,
        from: fromOf(read.data),
        text: shortened(text),
      };
};

/**
 * The next calls to make.
 *
 * @param lines - The conversation still to send.
 * @returns At most {@link MAX_FILES}, in order.
 */
export const batchesOf = (lines: readonly LogLine[]): Batch[] => {
  const batches: Batch[] = [];
  let used = 0;
  for (const line of lines) {
    const message = messageOf(line);
    if (message === null) continue;
    const bytes = utf8Bytes(JSON.stringify(message)) + 1;
    const last = batches.at(-1);
    if (last !== undefined && used + bytes < MAX_FILE_BYTES) {
      last.messages.push(message);
      last.end = line.end;
      used += bytes;
      continue;
    }
    if (batches.length === MAX_FILES) break;
    batches.push({ messages: [message], end: line.end });
    used = bytes;
  }
  return batches;
};
