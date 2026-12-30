/**
 * Toggling a task-list checkbox by the index the renderer gives it: only
 * checkboxes task lists render count, never task syntax in code (#286).
 * Pure.
 *
 * @packageDocumentation
 */

import { Conflict } from '../../api/errors.js';
import { taskCheckboxLines } from '../../services/taskList.js';
import { CONFLICT_MESSAGE } from './mutationChecks.js';
import { joinLines, splitLines } from './sourceLines.js';

/** The checkbox marker on a task item's line: its first `[ ]` or `[x]`. */
const CHECKBOX_MARKER = /\[[ xX]\]/;

/** A task item's line with its checkbox set. */
const withMarker = (text: string, checked: boolean): string =>
  text.replace(CHECKBOX_MARKER, checked ? '[x]' : '[ ]');

/**
 * Toggle a task-list checkbox.
 *
 * @param content - The file.
 * @param index - The checkbox's index (`data-checkbox-index`).
 * @param checked - Its new state.
 * @param expected - Its line as the caller read it, ticked or not.
 * @returns The updated content and the checkbox count, or `null` when the
 *   index is out of range.
 * @throws `SERVER_CONFLICT` (409) when another line, or none, has that index
 *   now.
 * @throws When the line the renderer mapped has no checkbox marker, so a
 *   line the index does not describe is never rewritten.
 */
export function toggleCheckbox(
  content: string,
  index: number,
  checked: boolean,
  expected?: string,
): { result: string; total: number } | null {
  const checkboxLines = taskCheckboxLines(content);
  const lineNumber = checkboxLines[index] as number | undefined;
  const lines = splitLines(content);
  const line = lineNumber === undefined ? undefined : lines.at(lineNumber - 1);
  if (
    expected !== undefined &&
    (!line || withMarker(line.text, false) !== withMarker(expected, false))
  )
    throw new Conflict(CONFLICT_MESSAGE);
  if (lineNumber === undefined) return null;

  if (!line || !CHECKBOX_MARKER.test(line.text))
    throw new Error(
      `Checkbox ${String(index)} maps to line ${String(lineNumber)}, which has no checkbox`,
    );
  line.text = withMarker(line.text, checked);
  return { result: joinLines(lines), total: checkboxLines.length };
}
