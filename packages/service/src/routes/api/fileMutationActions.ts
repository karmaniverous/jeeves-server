/**
 * The five Markdown file mutations of `POST /api/file/*` (edit-block, delete-block, insert-block, edit-cell, toggle-checkbox): each checks its own fields and line numbers, throwing `SERVER_INVALID_REQUEST` or `SERVER_NOT_FOUND`, and rewrites the file. No mutation changes a byte outside the lines it edits (line endings kept, #286) or creates a file; with `expected`, a file whose addressed lines changed since the caller read them answers `SERVER_CONFLICT` and is not written. Callers hold the per-file lock.
 *
 * @packageDocumentation
 */

import fs from 'node:fs/promises';

import {
  capArg,
  Conflict,
  InvalidRequest,
  NotFound,
} from '../../api/errors.js';
import { taskCheckboxLines } from '../../services/taskList.js';
import {
  joinLines,
  linesText,
  replaceLines,
  type SourceLine,
  splitLines,
} from './sourceLines.js';

/** The checkbox marker on a task item's line: its first `[ ]` or `[x]`. */
const CHECKBOX_MARKER = /\[[ xX]\]/;

/**
 * Toggle a task-list checkbox by the index the renderer gives it: only
 * checkboxes task lists render count, never task syntax in code (#286).
 * Returns the updated content, or null if the index is out of range.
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
  const line = lines[lineNumber - 1];
  line.text = line.text.replace(CHECKBOX_MARKER, checked ? '[x]' : '[ ]');
  return { result: joinLines(lines), total: checkboxLines.length };
}

/** Text of the addressed lines as the caller last read them. */
interface Expected {
  expected?: string;
}

interface EditBlockBody extends Expected {
  action: 'edit-block';
  startLine: number;
  endLine: number;
  content: string;
}

interface DeleteBlockBody extends Expected {
  action: 'delete-block';
  startLine: number;
  endLine: number;
}

interface InsertBlockBody extends Expected {
  action: 'insert-block';
  atLine: number;
  position: 'before' | 'after';
  content: string;
  context?: 'table-row';
}

interface EditCellBody extends Expected {
  action: 'edit-cell';
  line: number;
  col: number;
  content: string;
}

interface ToggleCheckboxBody {
  action: 'toggle-checkbox';
  index: number;
  checked: boolean;
}

/** A mutation request body. */
export type MutationBody =
  | EditBlockBody
  | DeleteBlockBody
  | InsertBlockBody
  | EditCellBody
  | ToggleCheckboxBody;

/** Read a file, throwing `SERVER_NOT_FOUND` when it can't be read. */
async function readExisting(filePath: string): Promise<string> {
  try {
    return await fs.readFile(filePath, 'utf8');
  } catch {
    throw new NotFound('File not found');
  }
}

/** Read a file as lines (`SERVER_NOT_FOUND` when missing). */
async function readFileLines(filePath: string): Promise<SourceLine[]> {
  return splitLines(await readExisting(filePath));
}

/** Write lines back. */
async function writeLines(
  filePath: string,
  lines: readonly SourceLine[],
): Promise<void> {
  await fs.writeFile(filePath, joinLines(lines), 'utf8');
}

/** Lines of new content, without the empty element a trailing break leaves. */
function contentLines(content: string): string[] {
  const newLines = content.split(/\r?\n/);
  if (newLines.length > 0 && newLines[newLines.length - 1] === '')
    newLines.pop();
  return newLines;
}

/** Message of `SERVER_CONFLICT` from a block edit. */
export const CONFLICT_MESSAGE =
  'The file changed since it was read; reload it and try again';

/**
 * Check the addressed lines still read as the caller saw them (line
 * endings aside). Without `expected` there is nothing to check.
 *
 * @throws `SERVER_CONFLICT` (409) when they differ or no longer exist.
 */
function checkExpected(
  lines: readonly SourceLine[],
  start: number,
  end: number,
  expected: string | undefined,
): void {
  if (expected === undefined) return;
  if (
    start < 1 ||
    end > lines.length ||
    linesText(lines, start, end) !== expected.replace(/\r\n/g, '\n')
  )
    throw new Conflict(CONFLICT_MESSAGE);
}

/**
 * Check a block range: `startLine` not after `endLine`.
 *
 * @throws `SERVER_INVALID_REQUEST` when reversed.
 */
function checkRangeOrder(startLine: number, endLine: number): void {
  if (startLine > endLine)
    throw new InvalidRequest('startLine must not exceed endLine');
}

/**
 * Check a block range lies within the file.
 *
 * @throws `SERVER_INVALID_REQUEST` when out of bounds.
 */
function checkRangeBounds(
  startLine: number,
  endLine: number,
  lines: readonly SourceLine[],
): void {
  if (startLine < 1 || endLine > lines.length)
    throw new InvalidRequest('Line range out of bounds');
}

async function editBlock(filePath: string, body: EditBlockBody) {
  const { startLine, endLine, content, expected } = body;
  if (
    typeof startLine !== 'number' ||
    typeof endLine !== 'number' ||
    typeof content !== 'string'
  )
    throw new InvalidRequest(
      'edit-block requires startLine, endLine, and content',
    );
  checkRangeOrder(startLine, endLine);
  if (content === '') throw new InvalidRequest('content must not be empty');

  const lines = await readFileLines(filePath);
  checkExpected(lines, startLine, endLine, expected);
  checkRangeBounds(startLine, endLine, lines);
  replaceLines(
    lines,
    startLine - 1,
    endLine - startLine + 1,
    contentLines(content),
  );
  await writeLines(filePath, lines);
}

async function deleteBlock(filePath: string, body: DeleteBlockBody) {
  const { startLine, endLine, expected } = body;
  if (typeof startLine !== 'number' || typeof endLine !== 'number')
    throw new InvalidRequest('delete-block requires startLine and endLine');
  checkRangeOrder(startLine, endLine);

  const lines = await readFileLines(filePath);
  checkExpected(lines, startLine, endLine, expected);
  checkRangeBounds(startLine, endLine, lines);
  replaceLines(lines, startLine - 1, endLine - startLine + 1, []);
  await writeLines(filePath, lines);
}

async function insertBlock(filePath: string, body: InsertBlockBody) {
  // Validate at runtime: body comes from user input and may not match the type.
  const { atLine, position, content, context, expected } =
    body as unknown as Record<string, unknown>;
  if (
    typeof atLine !== 'number' ||
    typeof content !== 'string' ||
    (position !== 'before' && position !== 'after')
  )
    throw new InvalidRequest(
      'insert-block requires atLine, content, and position (before|after)',
    );

  // Like every other action: a missing file is 404, never created (#286).
  const lines = await readFileLines(filePath);
  checkExpected(lines, atLine, atLine, expected as string | undefined);
  if (atLine < 1 || atLine > lines.length)
    throw new InvalidRequest('atLine out of bounds');

  const newLines = contentLines(content);
  const insertIdx = position === 'before' ? atLine - 1 : atLine;
  const toInsert: string[] = [];
  if (context === 'table-row') {
    // No blank-line separators for table rows
    toInsert.push(...newLines);
  } else {
    // Default context: insert with blank-line separators where the
    // adjacent lines aren't already blank.
    if (insertIdx !== 0 && lines[insertIdx - 1].text.trim() !== '')
      toInsert.push('');
    toInsert.push(...newLines);
    if (insertIdx < lines.length && lines[insertIdx].text.trim() !== '')
      toInsert.push('');
  }
  replaceLines(lines, insertIdx, 0, toInsert);
  await writeLines(filePath, lines);
}

async function editCell(filePath: string, body: EditCellBody) {
  const { line, col, content, expected } = body;
  if (
    typeof line !== 'number' ||
    typeof col !== 'number' ||
    typeof content !== 'string'
  )
    throw new InvalidRequest('edit-cell requires line, col, and content');

  const lines = await readFileLines(filePath);
  checkExpected(lines, line, line, expected);
  if (line < 1 || line > lines.length)
    throw new InvalidRequest('Line out of bounds');

  const rawLine = lines[line - 1].text;

  // Reject edits to separator rows (e.g. |---|:---:|---:|)
  if (/^\|?[\s:|-]+\|?$/.test(rawLine))
    throw new InvalidRequest('Cannot edit a separator row');

  const PIPE_PLACEHOLDER = '%%PIPE%%';

  // Replace escaped pipes with a placeholder before splitting
  const escaped = rawLine.replace(/\\\|/g, PIPE_PLACEHOLDER);
  const cells = escaped.split('|');

  const trimmed = escaped.trim();
  const dataStart = trimmed.startsWith('|') ? 1 : 0;
  const dataEnd = trimmed.endsWith('|') ? cells.length - 1 : cells.length; // exclusive

  if (col < 0 || col >= dataEnd - dataStart)
    throw new InvalidRequest('Column index out of bounds');

  // Escape unescaped pipes in user content to prevent breaking table structure
  const escapedContent = content.replace(/(?<!\\)\|/g, '\\|');

  // Replace the data cell, preserving spacing style
  cells[dataStart + col] = ` ${escapedContent} `;

  // Reconstruct and restore escaped pipes
  lines[line - 1].text = cells
    .join('|')
    .replace(new RegExp(PIPE_PLACEHOLDER, 'g'), '\\|');

  await writeLines(filePath, lines);
}

async function toggleCheckboxAction(
  filePath: string,
  body: ToggleCheckboxBody,
) {
  const { index, checked } = body;
  if (typeof index !== 'number' || typeof checked !== 'boolean')
    throw new InvalidRequest(
      'toggle-checkbox requires index (number) and checked (boolean)',
    );

  const toggled = toggleCheckbox(await readExisting(filePath), index, checked);
  if (!toggled)
    throw new InvalidRequest(`Checkbox index ${String(index)} out of range`);

  await fs.writeFile(filePath, toggled.result, 'utf8');
}

/**
 * Apply a mutation to a Markdown file.
 *
 * @param filePath - The file (absolute).
 * @param body - The mutation; its `action` must be a string.
 * @throws `SERVER_INVALID_REQUEST` for an unknown action or invalid fields,
 *   `SERVER_NOT_FOUND` when the file is missing, `SERVER_CONFLICT` when
 *   `expected` no longer matches.
 */
export async function applyMutation(
  filePath: string,
  body: MutationBody,
): Promise<void> {
  switch (body.action) {
    case 'edit-block':
      return editBlock(filePath, body);
    case 'delete-block':
      return deleteBlock(filePath, body);
    case 'insert-block':
      return insertBlock(filePath, body);
    case 'edit-cell':
      return editCell(filePath, body);
    case 'toggle-checkbox':
      return toggleCheckboxAction(filePath, body);
    default:
      throw new InvalidRequest(
        `Unknown action: ${capArg((body as { action: string }).action)}`,
      );
  }
}
