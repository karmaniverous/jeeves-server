/**
 * Picks the conversation out of a log's lines before anything is sent (server spec 3.23, Designs 14 and 16): the rest never leaves the machine. Pure.
 *
 * @packageDocumentation
 */

import { conversationOf } from '../../contracts/conversation.js';
import { parseJson } from '../json.js';
import type { LogLine } from './logTail.js';

/** A row with a card, or with the answers to one. */
const CARD_ROW =
  /"name":"(?:AskUserQuestion|[\w-]+__(?:ask|request)_decision)"|"toolUseResult":\{[^]*"answers":/;

/**
 * Whether a text names one of the other instances, of which this one learns
 * nothing: a card that does is the question about saving the conversation.
 *
 * @param text - JSON text.
 * @param others - The other instances' names.
 * @returns Whether it does.
 */
export const namesOther = (text: string, others: readonly string[]): boolean =>
  others.some((name) => text.includes(JSON.stringify(name).slice(1, -1)));

/**
 * The lines that hold conversation. A row that holds other things too is
 * written again without them; a line in no known form stays as it is.
 *
 * @param lines - The log's lines.
 * @param others - The names of the session's other instances.
 * @returns Those to send, each with its place in the log.
 */
export const saidIn = (
  lines: readonly LogLine[],
  others: readonly string[],
): LogLine[] =>
  lines.flatMap((line) => {
    if (line.text.trim() === '') return [];
    const row = parseJson(line.text);
    if (typeof row !== 'object' || row === null || Array.isArray(row))
      return [line];
    const said = conversationOf(row as Record<string, unknown>);
    if (!said.keep) return [];
    const text = said.row === row ? line.text : JSON.stringify(said.row);
    return CARD_ROW.test(text) && namesOther(text, others)
      ? []
      : [{ ...line, text }];
  });
