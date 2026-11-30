/**
 * The checks the Markdown file mutations share: line ranges, the `expected`
 * compare that turns a concurrent change into `SERVER_CONFLICT`, and the
 * lines of new content. Pure.
 *
 * @packageDocumentation
 */

import { Conflict, InvalidRequest } from '../../api/errors.js';
import { linesText, type SourceLine } from './sourceLines.js';

/** Message of `SERVER_CONFLICT` from a block edit. */
export const CONFLICT_MESSAGE =
  'The file changed since it was read; reload it and try again';

/** Any line break: CRLF, LF or a lone CR. */
const BREAK = /\r\n|\r|\n/;

/**
 * Lines of new content, without the empty element a trailing break leaves.
 *
 * @param content - The new text.
 * @returns Its lines.
 */
export function contentLines(content: string): string[] {
  const newLines = content.split(BREAK);
  if (newLines.length > 0 && newLines[newLines.length - 1] === '')
    newLines.pop();
  return newLines;
}

/**
 * Check the addressed lines still read as the caller saw them (line
 * endings aside). Without `expected` there is nothing to check.
 *
 * @param lines - The file's lines.
 * @param start - First addressed line (1-based).
 * @param end - Last addressed line.
 * @param expected - The caller's text of those lines.
 * @throws `SERVER_CONFLICT` (409) when they differ or no longer exist.
 */
export function checkExpected(
  lines: readonly SourceLine[],
  start: number,
  end: number,
  expected: string | undefined,
): void {
  if (expected === undefined) return;
  if (
    start < 1 ||
    end > lines.length ||
    linesText(lines, start, end) !== expected.split(BREAK).join('\n')
  )
    throw new Conflict(CONFLICT_MESSAGE);
}

/**
 * Check a block range: `startLine` not after `endLine`.
 *
 * @param startLine - First line.
 * @param endLine - Last line.
 * @throws `SERVER_INVALID_REQUEST` when reversed.
 */
export function checkRangeOrder(startLine: number, endLine: number): void {
  if (startLine > endLine)
    throw new InvalidRequest('startLine must not exceed endLine');
}

/**
 * Check a block range lies within the file.
 *
 * @param startLine - First line.
 * @param endLine - Last line.
 * @param lines - The file's lines.
 * @throws `SERVER_INVALID_REQUEST` when out of bounds.
 */
export function checkRangeBounds(
  startLine: number,
  endLine: number,
  lines: readonly SourceLine[],
): void {
  if (startLine < 1 || endLine > lines.length)
    throw new InvalidRequest('Line range out of bounds');
}
