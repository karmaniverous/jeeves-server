/**
 * The unified diff of a `fileEdit`, built from the positions of the replaced spans with no diff library (Decision 115): each changed region is widened to whole lines, regions on shared lines are joined, each gets 3 lines of context, and hunks whose context meets are merged. Its cost grows with the edits and the lines they touch, apart from one pass that counts line breaks, never with a comparison of the two texts. Capped in bytes (Decision 106): once the hunks built are past the cap, no more are built. One limit, in files with lone `\r` line breaks only: when a replacement's edge puts a `\n` right after a `\r` outside it (or takes one away), the two become (or stop being) one line break, and the diff, which reads each side's lines by the original's, shows one line too many or too few there; the file itself is written right. Pure.
 *
 * @packageDocumentation
 */

import type { EditRegion } from './fileEditText.js';
import {
  clipToBytes,
  countBreaks,
  lineEndOf,
  linesOf,
  lineStartOf,
} from './linePositions.js';
import { LINE_BREAK } from './sourceLines.js';

/** Lines of context around a change. */
const CONTEXT = 3;

/** What a diff prints after a last line that has no line break. */
const NO_NEWLINE = '\\ No newline at end of file';

/** A built diff. */
export interface EditDiff {
  /** The unified diff (`''` when nothing changed). */
  diff: string;
  /** True when it was cut at the byte cap. */
  truncated: boolean;
}

/** Changed lines of both texts, as whole lines. */
interface Block {
  /** Start of the block's first line in the original. */
  start: number;
  /** End of its last line in the original (after the line break). */
  end: number;
  /** Start of the block's first line in the edited text. */
  newStart: number;
  /** End of its last line in the edited text. */
  newEnd: number;
}

/**
 * The regions as blocks of whole lines, regions that share a line joined.
 *
 * @param original - The original text.
 * @param regions - The changed regions, in order.
 * @returns The blocks, in order, never sharing a line.
 */
function blocksOf(original: string, regions: readonly EditRegion[]): Block[] {
  const blocks: Block[] = [];
  for (const region of regions) {
    const previous = blocks.at(-1);
    // A region that starts on the last line of the block before it joins
    // that block without scanning the line again, so each line is scanned
    // once however many regions share it (#363 review).
    if (previous && region.origStart < previous.end) {
      if (region.origEnd >= previous.end)
        previous.end = lineEndOf(original, region.origEnd);
      previous.newEnd = region.newEnd + (previous.end - region.origEnd);
      continue;
    }
    const start = lineStartOf(original, region.origStart);
    const end = lineEndOf(original, region.origEnd);
    blocks.push({
      start,
      end,
      newStart: region.newStart - (region.origStart - start),
      newEnd: region.newEnd + (end - region.origEnd),
    });
  }
  return blocks;
}

/** One hunk under construction. */
interface Hunk {
  /** 1-based number of its first line in the original. */
  oldLine: number;
  /** 1-based number of its first line in the edited text. */
  newLine: number;
  /** Its lines: a marker (` `, `-`, `+`) and the line with its break. */
  lines: [marker: string, line: string][];
  /** End of its last line in the original (after trailing context). */
  end: number;
}

/** A block's changed lines, and the unchanged lines at its edges. */
interface Change {
  /** Unchanged lines at the block's start. */
  head: string[];
  /** The removed (`-`) and added (`+`) lines. */
  lines: Hunk['lines'];
  /** Unchanged lines at the block's end. */
  tail: string[];
}

/**
 * A block's lines as a change: the lines both sides share at its edges
 * set apart (a span that ends at a line break takes the next line into
 * its block), the rest removed and added.
 */
function changeOf(before: string[], after: string[]): Change {
  let head = 0;
  while (
    head < before.length &&
    head < after.length &&
    before[head] === after[head]
  )
    head++;
  let tail = 0;
  while (
    tail < before.length - head &&
    tail < after.length - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail++;
  const mark = (marker: string, lines: string[]): Hunk['lines'] =>
    lines.map((line) => [marker, line]);
  return {
    head: before.slice(0, head),
    lines: [
      ...mark('-', before.slice(head, before.length - tail)),
      ...mark('+', after.slice(head, after.length - tail)),
    ],
    tail: before.slice(before.length - tail),
  };
}

/** Up to {@link CONTEXT} whole lines of `text` that end at `at`. */
function linesBefore(text: string, at: number): string[] {
  let start = at;
  for (let n = 0; n < CONTEXT && start > 0; n++)
    start = lineStartOf(text, start - 1);
  return linesOf(text.slice(start, at));
}

/** Up to `count` whole lines of `text` that start at `at`. */
function linesAfter(text: string, at: number, count: number): string[] {
  let end = at;
  for (let n = 0; n < count && end < text.length; n++)
    end = lineEndOf(text, end);
  return linesOf(text.slice(at, end));
}

/** Lines as context lines of a hunk. */
const context = (lines: string[]): Hunk['lines'] =>
  lines.map((line) => [' ', line]);

/**
 * The hunks of a change: each block with its leading context, joined to
 * the hunk before when no more than twice the context lies between them,
 * and each hunk closed with its trailing context.
 *
 * @param original - The text before.
 * @param edited - The text after.
 * @param blocks - The changed blocks, in order.
 * @param budget - Characters of changed lines after which no further
 *   hunk is built.
 * @returns The hunks.
 */
function hunksOf(
  original: string,
  edited: string,
  blocks: Block[],
  budget: number,
): Hunk[] {
  const hunks: Hunk[] = [];
  let scanned = 0;
  let line = 1;
  let shift = 0;
  let built = 0;
  for (const block of blocks) {
    // Past the cap already: what follows would be cut anyway.
    if (built > budget) break;
    const before = linesOf(original.slice(block.start, block.end));
    const after = linesOf(edited.slice(block.newStart, block.newEnd));
    const change = changeOf(before, after);
    const blockShift = shift;
    shift += after.length - before.length;
    // The edits put this stretch back as it was: nothing to show.
    if (change.lines.length === 0) continue;
    for (const [, text] of change.lines) built += text.length + 1;
    // The changed lines alone: where they start and end in the original.
    const start = block.start + change.head.join('').length;
    const end = block.end - change.tail.join('').length;
    line += countBreaks(original, scanned, start);
    scanned = start;
    const previous = hunks.at(-1);
    const gap = previous ? original.slice(previous.end, start) : '';
    const reach = previous
      ? linesAfter(original, previous.end, 2 * CONTEXT).join('').length
      : -1;
    if (previous && gap.length <= reach) {
      previous.lines.push(...context(linesOf(gap)), ...change.lines);
      previous.end = end;
      continue;
    }
    const leading = linesBefore(original, start);
    hunks.push({
      oldLine: line - leading.length,
      newLine: line - leading.length + blockShift,
      lines: [...context(leading), ...change.lines],
      end,
    });
  }
  for (const hunk of hunks)
    hunk.lines.push(...context(linesAfter(original, hunk.end, CONTEXT)));
  return hunks;
}

/** A hunk as text: its header and its lines. */
function hunkText(hunk: Hunk): string[] {
  const count = (markers: string) =>
    hunk.lines.filter(([marker]) => markers.includes(marker)).length;
  const range = (start: number, n: number) =>
    `${String(n === 0 ? start - 1 : start)},${String(n)}`;
  const out = [
    `@@ -${range(hunk.oldLine, count(' -'))} +${range(hunk.newLine, count(' +'))} @@`,
  ];
  for (const [marker, line] of hunk.lines) {
    const text = line.replace(new RegExp(`(?:${LINE_BREAK.source})$`), '');
    out.push(marker + text);
    if (text === line) out.push(NO_NEWLINE);
  }
  return out;
}

/**
 * The unified diff of an edit.
 *
 * @param name - The file's browse path, for the header.
 * @param original - The text before.
 * @param edited - The text after.
 * @param regions - The changed regions (`fileEditText.ts`).
 * @param maxBytes - The diff's cap in UTF-8 bytes.
 * @returns The diff and whether it was cut.
 */
export function unifiedDiff(
  name: string,
  original: string,
  edited: string,
  regions: readonly EditRegion[],
  maxBytes: number,
): EditDiff {
  const hunks = hunksOf(
    original,
    edited,
    blocksOf(original, regions),
    maxBytes,
  );
  if (hunks.length === 0) return { diff: '', truncated: false };
  const lines = [`--- a${name}`, `+++ b${name}`, ...hunks.flatMap(hunkText)];
  // Stop once past the cap: a huge line is never joined whole.
  const kept: string[] = [];
  let size = 0;
  for (const line of lines) {
    if (size > maxBytes) break;
    kept.push(line.slice(0, maxBytes + 1));
    size += line.length + 1;
  }
  const diff = kept.join('\n') + '\n';
  const clipped = clipToBytes(diff, maxBytes);
  return { diff: clipped, truncated: clipped !== diff };
}
