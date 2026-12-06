/**
 * Positions of lines in a text, for the diff `fileEdit` builds from offsets (`fileEditDiff.ts`): the start and end of the line a position is on, a text as lines that keep their breaks, a count of line breaks in a stretch, and a cut to a number of UTF-8 bytes. A line break is `\r\n`, `\r` or `\n`, as `sourceLines.ts` reads them. Pure.
 *
 * @packageDocumentation
 */

import { LINE_BREAK } from './sourceLines.js';

const isBreak = (char: string | undefined): boolean =>
  char === '\n' || char === '\r';

/** True when `at` lies between the `\r` and `\n` of one line break. */
const insideBreak = (text: string, at: number): boolean =>
  at > 0 && text[at - 1] === '\r' && text[at] === '\n';

/**
 * The start of the line a position is on.
 *
 * @param text - The text.
 * @param at - A position in it.
 * @returns The offset of the line's first character.
 */
export function lineStartOf(text: string, at: number): number {
  let start = insideBreak(text, at) ? at - 1 : at;
  while (start > 0 && !isBreak(text[start - 1])) start--;
  return start;
}

/**
 * The end of the line a position is on, after its line break.
 *
 * @param text - The text.
 * @param at - A position in it.
 * @returns The offset after the line's break, or the text's length.
 */
export function lineEndOf(text: string, at: number): number {
  if (insideBreak(text, at)) return at + 1;
  let end = at;
  while (end < text.length && !isBreak(text[end])) end++;
  if (end === text.length) return end;
  return end + (text[end] === '\r' && text[end + 1] === '\n' ? 2 : 1);
}

/**
 * The lines of a text, each with its line break.
 *
 * @param text - The text.
 * @returns Its lines; none for an empty text.
 */
export function linesOf(text: string): string[] {
  const lines: string[] = [];
  for (let at = 0; at < text.length;) {
    const end = lineEndOf(text, at);
    lines.push(text.slice(at, end));
    at = end;
  }
  return lines;
}

/**
 * The number of line breaks that start in `text[from, to)`.
 *
 * @param text - The text.
 * @param from - Where to start counting.
 * @param to - Where to stop (exclusive).
 * @returns The count.
 */
export function countBreaks(text: string, from: number, to: number): number {
  const pattern = new RegExp(LINE_BREAK.source, 'g');
  pattern.lastIndex = from;
  let count = 0;
  for (let m = pattern.exec(text); m && m.index < to; m = pattern.exec(text))
    count++;
  return count;
}

/**
 * A text cut to a number of UTF-8 bytes, never inside a character.
 *
 * @param text - The text.
 * @param maxBytes - The cap.
 * @returns The text, or its longest prefix that fits.
 */
export function clipToBytes(text: string, maxBytes: number): string {
  const bytes = Buffer.from(text, 'utf8');
  if (bytes.length <= maxBytes) return text;
  let end = maxBytes;
  // Back off a continuation byte: the character it belongs to is cut.
  while (end > 0 && (bytes[end] & 0xc0) === 0x80) end--;
  return bytes.subarray(0, end).toString('utf8');
}
