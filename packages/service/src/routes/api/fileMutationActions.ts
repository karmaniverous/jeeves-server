/**
 * The five Markdown file mutations of `POST /api/file/*` (edit-block, delete-block, insert-block, edit-cell, toggle-checkbox): each checks its own fields and line numbers, throwing `SERVER_INVALID_REQUEST` or `SERVER_NOT_FOUND`, and rewrites the file through the write path (`util/replaceFile.ts`, Decision 103). No mutation changes a byte outside the lines it edits (line endings kept, #286) or creates a file; with `expected`, a file whose addressed lines changed since the caller read them answers `SERVER_CONFLICT` and is not written. Callers hold the per-file lock.
 *
 * @packageDocumentation
 */

import fs from 'node:fs/promises';

import { capArg, InvalidRequest, NotFound } from '../../api/errors.js';
import { invalidateListing } from '../../services/listingDetails.js';
import { sha256Of } from '../../util/fileSha256.js';
import { replaceFile } from '../../util/replaceFile.js';
import {
  checkExpected,
  checkRangeBounds,
  checkRangeOrder,
  contentLines,
} from './mutationChecks.js';
import {
  joinLines,
  replaceLines,
  type SourceLine,
  splitLines,
} from './sourceLines.js';
import { joinTableRow, splitTableRow } from './tableRow.js';
import { toggleCheckbox } from './toggleCheckbox.js';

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

/** The bytes a mutation wrote: how many, and their hex SHA-256. */
interface WrittenBytes {
  size: number;
  sha256: string;
}

/**
 * Write a file's new text through the write path (Decision 103); its
 * folder's cached listing details go stale.
 */
async function writeText(
  filePath: string,
  text: string,
): Promise<WrittenBytes> {
  const bytes = Buffer.from(text, 'utf8');
  await replaceFile(filePath, bytes);
  invalidateListing(filePath);
  return { size: bytes.length, sha256: sha256Of(bytes) };
}

/** Write lines back. */
function writeLines(
  filePath: string,
  lines: readonly SourceLine[],
): Promise<WrittenBytes> {
  return writeText(filePath, joinLines(lines));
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
  return writeLines(filePath, lines);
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
  return writeLines(filePath, lines);
}

/** A body's fields before they are checked. */
type Unchecked = Partial<Record<keyof InsertBlockBody, unknown>>;

async function insertBlock(filePath: string, body: InsertBlockBody) {
  // Validate at runtime: body comes from user input and may not match the type.
  const { atLine, position, content, context, expected }: Unchecked = body;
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
  return writeLines(filePath, lines);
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

  const row = splitTableRow(lines[line - 1].text);

  // Reject edits to separator rows (e.g. |---|:---:|---:|)
  if (/^[\s:|-]+$/.test(row.parts.join('|')))
    throw new InvalidRequest('Cannot edit a separator row');

  if (col < 0 || col >= row.count)
    throw new InvalidRequest('Column index out of bounds');

  // Escape unescaped pipes in user content to prevent breaking table
  // structure; replace the data cell, preserving spacing style.
  row.parts[row.first + col] = ` ${content.replace(/(?<!\\)\|/g, '\\|')} `;
  lines[line - 1].text = joinTableRow(row);

  return writeLines(filePath, lines);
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

  return writeText(filePath, toggled.result);
}

/**
 * Apply a mutation to a Markdown file.
 *
 * @param filePath - The file (absolute; its real path, whose lock the
 *   caller holds).
 * @param body - The mutation; its `action` must be a string.
 * @throws `SERVER_INVALID_REQUEST` for an unknown action or invalid fields,
 *   `SERVER_NOT_FOUND` when the file is missing, `SERVER_CONFLICT` when
 *   `expected` no longer matches.
 * @returns What was written.
 */
export async function applyMutation(
  filePath: string,
  body: MutationBody,
): Promise<WrittenBytes> {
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
