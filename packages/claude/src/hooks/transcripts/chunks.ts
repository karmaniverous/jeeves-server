/**
 * Cuts a log's new lines into transcript chunks under the body limit (Claude plugin spec §4.7, §4.13): runs of whole lines, and a line too long for one chunk sent in parts that all carry the line's own offsets. Each unit is acknowledged as a whole. Pure.
 *
 * @packageDocumentation
 */

import { utf8Bytes } from '../../contracts/common.js';
import {
  MAX_CHUNK_BYTES,
  type TranscriptChunk,
} from '../../contracts/transcriptChunk.js';
import type { LogLine } from './logTail.js';

/** What every chunk of one log carries. */
export type ChunkBase = Omit<
  TranscriptChunk,
  'offset' | 'endOffset' | 'lines' | 'part' | 'final'
>;

/** Chunks acknowledged together: one run of lines, or every part of one line. */
export interface ChunkUnit {
  chunks: TranscriptChunk[];
  /** The offset an acknowledgement of every chunk moves to. */
  endOffset: number;
}

/** The largest offset or part number a chunk is measured with. */
const WIDEST = Number.MAX_SAFE_INTEGER;

/**
 * The bytes a string takes as a JSON string, its quotes left out.
 *
 * @param text - The string.
 * @returns Its escaped length in UTF-8 bytes.
 */
export const jsonBytes = (text: string): number =>
  utf8Bytes(JSON.stringify(text)) - 2;

/**
 * The bytes of a chunk with no lines, measured with the widest offsets and
 * part, so that whatever its real numbers, lines within the rest fit.
 *
 * @param base - What every chunk carries.
 * @returns The bytes.
 */
const emptyBytes = (base: ChunkBase): number =>
  utf8Bytes(
    JSON.stringify({
      ...base,
      offset: WIDEST,
      endOffset: WIDEST,
      lines: [],
      part: { index: WIDEST, of: WIDEST },
      final: false,
    } satisfies TranscriptChunk),
  );

/** The short escapes JSON gives control characters. */
const SHORT_ESCAPES = new Set([0x08, 0x09, 0x0a, 0x0c, 0x0d]);

/**
 * The bytes one character takes in a JSON string, as `JSON.stringify`
 * writes it: `"` and `\\` escaped, control characters and lone surrogates as
 * escapes, everything else as UTF-8.
 *
 * @param char - One code point (or a lone surrogate).
 * @returns Its bytes.
 */
export const charJsonBytes = (char: string): number => {
  const code = char.codePointAt(0) ?? 0;
  if (code === 0x22 || code === 0x5c || SHORT_ESCAPES.has(code)) return 2;
  if (code < 0x20 || (code >= 0xd800 && code <= 0xdfff)) return 6;
  if (code < 0x80) return 1;
  if (code < 0x800) return 2;
  return code < 0x10000 ? 3 : 4;
};

/**
 * A long line cut into fragments, each within `room` bytes as a JSON string,
 * never inside a character.
 *
 * @param text - The line.
 * @param room - The bytes a fragment may take.
 * @returns The fragments.
 */
export const fragments = (text: string, room: number): string[] => {
  const out: string[] = [];
  let current = '';
  let size = 0;
  for (const char of text) {
    const bytes = charJsonBytes(char);
    if (size + bytes > room && current !== '') {
      out.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += bytes;
  }
  if (current !== '') out.push(current);
  return out;
};

/**
 * Cuts lines into units of chunks.
 *
 * @param lines - The log's new complete lines, in order.
 * @param base - What every chunk carries.
 * @param limit - The body limit in bytes; a body stays below it.
 * @returns The units, in order.
 */
export const planChunks = (
  lines: readonly LogLine[],
  base: ChunkBase,
  limit: number = MAX_CHUNK_BYTES,
): ChunkUnit[] => {
  // A line takes its JSON string's bytes, quotes included, and a comma
  // (counted for every line, the first too); the body stays below the
  // limit, so it may take `limit - 1` bytes.
  const room = limit - 1 - emptyBytes(base);
  const units: ChunkUnit[] = [];
  let run: LogLine[] = [];
  let used = 0;
  const flush = (): void => {
    if (run.length === 0) return;
    const endOffset = run[run.length - 1].end;
    units.push({
      chunks: [
        {
          ...base,
          offset: run[0].start,
          endOffset,
          lines: run.map((line) => line.text),
          part: null,
          final: false,
        },
      ],
      endOffset,
    });
    run = [];
    used = 0;
  };
  for (const line of lines) {
    const bytes = jsonBytes(line.text) + 3;
    if (bytes > room) {
      flush();
      const parts = fragments(line.text, room - 3);
      units.push({
        chunks: parts.map((fragment, index) => ({
          ...base,
          offset: line.start,
          endOffset: line.end,
          lines: [fragment],
          part: { index, of: parts.length },
          final: false,
        })),
        endOffset: line.end,
      });
      continue;
    }
    if (used + bytes > room) flush();
    run.push(line);
    used += bytes;
  }
  flush();
  return units;
};
