/**
 * Toggling a task-list checkbox by the index the renderer gives it: only
 * checkboxes task lists render count, never task syntax in code (#286).
 * Pure.
 *
 * @packageDocumentation
 */

import { taskCheckboxLines } from '../../services/taskList.js';
import { joinLines, splitLines } from './sourceLines.js';

/** The checkbox marker on a task item's line: its first `[ ]` or `[x]`. */
const CHECKBOX_MARKER = /\[[ xX]\]/;

/**
 * Toggle a task-list checkbox.
 *
 * @param content - The file.
 * @param index - The checkbox's index (`data-checkbox-index`).
 * @param checked - Its new state.
 * @returns The updated content and the checkbox count, or `null` when the
 *   index is out of range.
 * @throws When the line the renderer mapped has no checkbox marker, so a
 *   line the index does not describe is never rewritten.
 */
export function toggleCheckbox(
  content: string,
  index: number,
  checked: boolean,
): { result: string; total: number } | null {
  const checkboxLines = taskCheckboxLines(content);
  const lineNumber = checkboxLines[index] as number | undefined;
  if (lineNumber === undefined) return null;

  const lines = splitLines(content);
  const line = lines[lineNumber - 1] as (typeof lines)[number] | undefined;
  if (!line || !CHECKBOX_MARKER.test(line.text))
    throw new Error(
      `Checkbox ${String(index)} maps to line ${String(lineNumber)}, which has no checkbox`,
    );
  line.text = line.text.replace(CHECKBOX_MARKER, checked ? '[x]' : '[ ]');
  return { result: joinLines(lines), total: checkboxLines.length };
}
