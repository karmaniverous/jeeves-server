/**
 * `fileEdit`'s edits applied to a text (Decisions 93, 106, 110): ordered literal find-and-replace, each edit on the text as the earlier ones left it, all or none. An `oldText` is matched as sent first; only when that doesn't give exactly `count` matches is it matched again with its line breaks written as the file's own. `newText` takes the line ending at the match: the one inside the matched text when it has one, otherwise the file's own. Nothing outside the replaced spans changes. Also returns where the text changed, as regions in the original and in the edited text, which the diff is built from (Decision 115). Pure.
 *
 * @packageDocumentation
 */

import type { FileEditEdit } from '@karmaniverous/jeeves-server-core';

import { eolOf, LINE_BREAK, withEol } from './sourceLines.js';

/** A changed stretch of text: where it was, and where its replacement is. */
export interface EditRegion {
  /** Start in the original text. */
  origStart: number;
  /** End (exclusive) in the original text. */
  origEnd: number;
  /** Start in the edited text. */
  newStart: number;
  /** End (exclusive) in the edited text. */
  newEnd: number;
}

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
 * Where a text occurs in another, left to right, without overlaps.
 *
 * @param text - The text searched.
 * @param needle - The text to find (not empty).
 * @returns The start of each occurrence.
 */
export function occurrences(text: string, needle: string): number[] {
  const starts: number[] = [];
  for (
    let at = text.indexOf(needle);
    at !== -1;
    at = text.indexOf(needle, at + needle.length)
  )
    starts.push(at);
  return starts;
}

/**
 * Record one replacement in the regions: `[start, end)` of the current
 * text became `length` characters. A replacement that overlaps or touches
 * earlier regions is merged with them, so each region still maps a stretch
 * of the original to a stretch of the current text.
 *
 * @param regions - The regions so far, in order (changed in place).
 * @param start - Start of the replaced span, in the current text.
 * @param end - Its end (exclusive).
 * @param length - The replacement's length.
 */
export function recordReplacement(
  regions: EditRegion[],
  start: number,
  end: number,
  length: number,
): void {
  const delta = length - (end - start);
  let first = regions.findIndex((region) => region.newEnd >= start);
  if (first === -1) first = regions.length;
  let last = first - 1;
  while (last + 1 < regions.length && regions[last + 1].newStart <= end) last++;
  let merged: EditRegion;
  if (last < first) {
    // Between regions: the original lies as far back as the region before
    // has moved the text.
    const before = regions.at(first - 1);
    const moved = first > 0 && before ? before.newEnd - before.origEnd : 0;
    merged = {
      origStart: start - moved,
      origEnd: end - moved,
      newStart: start,
      newEnd: start + length,
    };
  } else {
    const head = regions[first];
    const tail = regions[last];
    merged = {
      origStart: head.origStart - Math.max(0, head.newStart - start),
      origEnd: tail.origEnd + Math.max(0, end - tail.newEnd),
      newStart: Math.min(start, head.newStart),
      newEnd: Math.max(end, tail.newEnd) + delta,
    };
  }
  regions.splice(first, Math.max(0, last - first + 1), merged);
  for (const region of regions.slice(first + 1)) {
    region.newStart += delta;
    region.newEnd += delta;
  }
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
  const regions: EditRegion[] = [];
  let text = original;
  edits.forEach((edit, index) => {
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
    // Right to left, so each span is still where the search found it.
    for (const start of [...starts].reverse())
      recordReplacement(
        regions,
        start,
        start + matched.length,
        replacement.length,
      );
    text = pieces.join('');
  });
  return { text, regions };
}
