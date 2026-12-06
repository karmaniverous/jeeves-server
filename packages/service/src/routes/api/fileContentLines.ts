/**
 * `fileContent`'s partial reads (Decisions 101, 111, 115): a range of lines (`startLine`, `lineCount`) with their own line endings, and a literal, case-sensitive, one-line search (`find`) that lists matching lines, clipped around the first match, a page at a time. Lines are counted as an editor counts them: a final line break ends the last line, it doesn't start an empty one. Columns and the clip count Unicode code points and never split one. Pure.
 *
 * @packageDocumentation
 */

import {
  type fileContentMatchSchema,
  type fileContentReadingQuerySchema,
  type fileContentResponseSchema,
  FIND_MAX_MATCHES,
  FIND_TEXT_MAX_CHARS,
} from '@karmaniverous/jeeves-server-core';
import type { z } from 'zod';

import { InvalidRequest } from '../../api/errors.js';
import { joinLines, type SourceLine, splitLines } from './sourceLines.js';

/** A `fileContent` reply, as its schema has it. */
type Reply = z.infer<typeof fileContentResponseSchema>;

/** The lines a reply covers, and the file's line count. */
export type LineWindow = Required<
  Pick<Reply, 'lineStart' | 'lineEnd' | 'totalLines'>
>;

/** One line `find` matched. */
type LineMatch = z.infer<typeof fileContentMatchSchema>;

/** A `find` reply's fields. */
export type FindResult = LineWindow &
  Required<Pick<Reply, 'matches' | 'totalMatches' | 'truncated'>> &
  Pick<Reply, 'nextStartLine'>;

/** The lines asked for. */
export type LineQuery = Pick<
  z.infer<typeof fileContentReadingQuerySchema>,
  'startLine' | 'lineCount'
>;

/**
 * A text's lines, as an editor numbers them: the empty piece after a final
 * line break is no line, and an empty file has none.
 *
 * @param content - The file's text.
 * @returns The lines, each with its own line break.
 */
export function fileLines(content: string): SourceLine[] {
  const lines = splitLines(content);
  const tail = lines.at(-1);
  if (tail?.text === '' && tail.eol === '') lines.pop();
  return lines;
}

/**
 * The window of lines a query asks for.
 *
 * @param totalLines - Lines in the file.
 * @param query - `startLine` (default 1) and `lineCount` (default: to the
 *   end).
 * @returns The window, ending at the file's last line at most.
 * @throws `SERVER_INVALID_REQUEST` (400) when `startLine` is past the end.
 */
export function lineWindow(totalLines: number, query: LineQuery): LineWindow {
  const lineStart = query.startLine ?? 1;
  if (lineStart > Math.max(totalLines, 1))
    throw new InvalidRequest(
      `startLine ${String(lineStart)} is past the end of the file, which has ${String(totalLines)} lines`,
    );
  const lineEnd =
    query.lineCount === undefined
      ? totalLines
      : Math.min(totalLines, lineStart + query.lineCount - 1);
  return { lineStart, lineEnd, totalLines };
}

/**
 * A range of a text's lines.
 *
 * @param content - The file's text.
 * @param query - The lines asked for.
 * @returns Those lines with their own line endings, and the window.
 * @throws `SERVER_INVALID_REQUEST` (400) when `startLine` is past the end.
 */
export function readLines(
  content: string,
  query: LineQuery,
): LineWindow & { content: string } {
  const lines = fileLines(content);
  const window = lineWindow(lines.length, query);
  return {
    content: joinLines(lines.slice(window.lineStart - 1, window.lineEnd)),
    ...window,
  };
}

/** True when a UTF-16 unit is the second half of a surrogate pair. */
const isLowSurrogate = (text: string, at: number): boolean => {
  const unit = text.charCodeAt(at);
  return unit >= 0xdc00 && unit <= 0xdfff;
};

/** `at` moved forward by up to `count` code points. */
function forward(text: string, at: number, count: number): number {
  let index = at;
  for (let n = 0; n < count && index < text.length; n++)
    index += (text.codePointAt(index) ?? 0) > 0xffff ? 2 : 1;
  return index;
}

/** `at` moved back by up to `count` code points. */
function back(text: string, at: number, count: number): number {
  let index = at;
  for (let n = 0; n < count && index > 0; n++)
    index -= index > 1 && isLowSurrogate(text, index - 1) ? 2 : 1;
  return index;
}

/** The number of code points in `text[0, end)`. */
function codePoints(text: string, end: number): number {
  let count = 0;
  for (let index = 0; index < end; count++)
    index += (text.codePointAt(index) ?? 0) > 0xffff ? 2 : 1;
  return count;
}

/**
 * A line as a match shows it: whole when it has at most `max` code points,
 * otherwise `max` code points around the match (the match centred, or its
 * start when it is longer than the clip).
 *
 * @param line - The line's text.
 * @param at - Where the match starts (UTF-16 index).
 * @param find - The text matched.
 * @param max - The clip, in code points.
 * @returns The text and whether it was clipped.
 */
export function clipAround(
  line: string,
  at: number,
  find: string,
  max: number = FIND_TEXT_MAX_CHARS,
): { text: string; clipped: boolean } {
  if (forward(line, 0, max) === line.length)
    return { text: line, clipped: false };
  const matched = codePoints(find, find.length);
  let start = back(line, at, Math.max(0, Math.floor((max - matched) / 2)));
  // Near the end of the line: show its last `max` code points instead.
  if (forward(line, start, max) === line.length)
    start = back(line, line.length, max);
  return { text: line.slice(start, forward(line, start, max)), clipped: true };
}

/** A UTF-8 byte order mark, as decoded. */
const BOM = '\uFEFF';

/**
 * Search a text's lines for a literal text.
 *
 * @param content - The file's text.
 * @param find - The text to find (one line, case-sensitive).
 * @param query - The window to search (default: the whole file).
 * @returns Up to {@link FIND_MAX_MATCHES} matching lines, how many lines of
 *   the window match, and where to continue when some were left out.
 * @throws `SERVER_INVALID_REQUEST` (400) when `startLine` is past the end.
 */
export function findInLines(
  content: string,
  find: string,
  query: LineQuery,
): FindResult {
  const lines = fileLines(content);
  const window = lineWindow(lines.length, query);
  const matches: LineMatch[] = [];
  let totalMatches = 0;
  let nextStartLine: number | undefined;
  for (let line = window.lineStart; line <= window.lineEnd; line++) {
    // A byte order mark is no column of line 1 (#363 review); ranged reads
    // and fileEdit keep it.
    const raw = lines[line - 1].text;
    const text = line === 1 && raw.startsWith(BOM) ? raw.slice(1) : raw;
    const at = text.indexOf(find);
    if (at === -1) continue;
    totalMatches++;
    if (matches.length === FIND_MAX_MATCHES) {
      nextStartLine ??= line;
      continue;
    }
    matches.push({
      line,
      column: codePoints(text, at) + 1,
      ...clipAround(text, at, find),
    });
  }
  return {
    ...window,
    matches,
    totalMatches,
    truncated: nextStartLine !== undefined,
    ...(nextStartLine === undefined ? {} : { nextStartLine }),
  };
}
