/**
 * `fileEdit`'s edits applied to a text (Decisions 93, 106, 110): ordered literal find-and-replace, each edit on the text as the earlier ones left it, all or none. An `oldText` is matched as sent first; only when that doesn't give exactly `count` matches is it matched again with its line breaks written as the file's own. A match never takes half of a `\r\n`, so an `oldText` that starts with `\n` finds a CRLF line break on the second pass, whole. `newText` takes the line ending at the match: the one inside the matched text when it has one, otherwise the file's own. Nothing outside the replaced spans changes. Also returns where the text changed, as regions in the original and in the edited text, which the diff is built from (Decision 115). Pure.
 *
 * @packageDocumentation
 */

import type { FileEditEdit } from '@karmaniverous/jeeves-server-core';

import { type EditRegion, recordReplacements } from './fileEditRegions.js';
import { eolOf, LINE_BREAK, withEol } from './sourceLines.js';

export type { EditRegion };

/** The outcome of applying a list of edits. */
export interface EditOutcome {
  /** The edited text. */
  text: string;
  /** The changed regions, in order, never overlapping or touching. */
  regions: EditRegion[];
}

/** An edit that didn't match exactly `count` times. */
export class EditMismatch extends Error {
  /**
   * @param index - The edit's index in `edits` (0-based).
   * @param count - The matches it asked for.
   * @param found - The matches of `oldText` as sent.
   * @param foundConverted - The matches with its line breaks as the file's
   *   own; undefined when that is the same text.
   */
  constructor(
    readonly index: number,
    readonly count: number,
    readonly found: number,
    readonly foundConverted: number | undefined,
  ) {
    const times = (n: number) => (n === 1 ? 'once' : `${String(n)} times`);
    const converted =
      foundConverted === undefined
        ? ''
        : ` (${times(foundConverted)} with its line breaks as the file's own)`;
    super(
      `edits[${String(index)}]: oldText matches ${times(found)}${converted}, not ${times(count)} as count asks; nothing was written`,
    );
    this.name = 'EditMismatch';
  }
}

/**
 * True when a match would take half of a `\r\n`: it starts on the `\n` or
 * ends on the `\r`. Such a match is no match: replacing it would leave a
 * lone `\r` or write another line ending into the file (Decision 110).
 */
const splitsBreak = (text: string, at: number, length: number): boolean =>
  (text[at] === '\n' && text[at - 1] === '\r') ||
  (text[at + length - 1] === '\r' && text[at + length] === '\n');

/**
 * Where a text occurs in another, left to right, without overlaps, never
 * through the middle of a `\r\n`.
 *
 * @param text - The text searched.
 * @param needle - The text to find (not empty).
 * @returns The start of each occurrence.
 */
export function occurrences(text: string, needle: string): number[] {
  const starts: number[] = [];
  let at = text.indexOf(needle);
  while (at !== -1) {
    const split = splitsBreak(text, at, needle.length);
    if (!split) starts.push(at);
    at = text.indexOf(needle, at + (split ? 1 : needle.length));
  }
  return starts;
}

/** One edit resolved against the current text. */
interface Resolved {
  /** The text that matched (as sent, or with the file's line breaks). */
  matched: string;
  /** Where it matched. */
  starts: number[];
}

/**
 * Match one edit: as sent first, then with the file's line breaks.
 *
 * @param text - The current text.
 * @param edit - The edit.
 * @param index - Its index.
 * @param fileEol - The file's own line break.
 * @returns What matched, exactly `count` times.
 * @throws {@link EditMismatch} otherwise.
 */
function resolve(
  text: string,
  edit: FileEditEdit,
  index: number,
  fileEol: string,
): Resolved {
  const count = edit.count ?? 1;
  const literal = occurrences(text, edit.oldText);
  if (literal.length === count)
    return { matched: edit.oldText, starts: literal };
  const converted = withEol(edit.oldText, fileEol);
  const again =
    converted === edit.oldText ? undefined : occurrences(text, converted);
  if (again?.length === count) return { matched: converted, starts: again };
  throw new EditMismatch(index, count, literal.length, again?.length);
}

/** The text and regions between two edits. */
interface EditState {
  text: string;
  regions: EditRegion[];
}

/**
 * Apply one edit to the text the earlier ones left.
 *
 * @param state - The text and regions so far.
 * @param edit - The edit.
 * @param index - Its index.
 * @param fileEol - The file's own line break.
 * @returns The text and regions after it.
 * @throws {@link EditMismatch}.
 */
function applyEdit(
  { text, regions }: EditState,
  edit: FileEditEdit,
  index: number,
  fileEol: string,
): EditState {
  const { matched, starts } = resolve(text, edit, index, fileEol);
  // The line ending at the match: the one inside it, else the file's.
  const eol = LINE_BREAK.exec(matched)?.[0] ?? fileEol;
  const replacement = withEol(edit.newText, eol);
  const pieces: string[] = [];
  let from = 0;
  for (const start of starts) {
    pieces.push(text.slice(from, start), replacement);
    from = start + matched.length;
  }
  pieces.push(text.slice(from));
  return {
    text: pieces.join(''),
    regions: recordReplacements(
      regions,
      starts.map((start) => ({ start, end: start + matched.length })),
      replacement.length,
    ),
  };
}

/**
 * Apply edits to a text, in order.
 *
 * @param original - The file's text.
 * @param edits - The edits (each `oldText` non-empty).
 * @returns The edited text and the changed regions.
 * @throws {@link EditMismatch} when an edit doesn't match exactly its
 *   `count` times in the text as the earlier edits left it.
 */
export function applyEdits(
  original: string,
  edits: readonly FileEditEdit[],
): EditOutcome {
  const fileEol = eolOf(original);
  return edits.reduce<EditState>(
    (state, edit, index) => applyEdit(state, edit, index, fileEol),
    { text: original, regions: [] },
  );
}

/**
 * {@link applyEdits}, letting other requests run between edits: each edit
 * searches and rebuilds the whole text, which for a large file and many
 * edits would otherwise hold the event loop (Decision 115).
 *
 * @param original - The file's text.
 * @param edits - The edits.
 * @returns The edited text and the changed regions.
 * @throws {@link EditMismatch}, as {@link applyEdits}.
 */
export async function applyEditsInTurns(
  original: string,
  edits: readonly FileEditEdit[],
): Promise<EditOutcome> {
  const fileEol = eolOf(original);
  let state: EditState = { text: original, regions: [] };
  for (const [index, edit] of edits.entries()) {
    state = applyEdit(state, edit, index, fileEol);
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  return state;
}
