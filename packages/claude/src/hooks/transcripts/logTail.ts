/**
 * Reads what a log holds past an offset: its complete lines only, up to the last newline, since Claude Code writes the log asynchronously and a line can still be half written (Claude plugin spec §4.7). Reads one file.
 *
 * @packageDocumentation
 */

import { open } from 'node:fs/promises';

import { isFsError } from '../state/fsErrors.js';

/** One complete log line and where it lies. */
export interface LogLine {
  /** The line's text, without its newline (or a `\r` before it). */
  text: string;
  /** Its first byte. */
  start: number;
  /** The byte after its newline. */
  end: number;
}

/** How much is read at once. */
const BLOCK_BYTES = 1024 * 1024;

/** At most this many bytes are read in one go; the rest waits for the next. */
export const MAX_TAIL_BYTES = 16 * 1024 * 1024;

/**
 * The complete lines of a log from `from`, read in blocks of 1 MiB until a
 * block ends past `maxBytes` (a line longer than that is read whole).
 *
 * @param path - The log.
 * @param from - The byte offset to read from.
 * @param maxBytes - How much to read before stopping at a line's end.
 * @returns The lines, or `null` when the log is gone. None when it holds
 *   nothing new, or is shorter than `from` (it was replaced).
 */
export const readLogTail = async (
  path: string,
  from: number,
  maxBytes = MAX_TAIL_BYTES,
): Promise<LogLine[] | null> => {
  let handle;
  try {
    handle = await open(path, 'r');
  } catch (error) {
    if (isFsError(error, 'ENOENT')) return null;
    throw error;
  }
  try {
    const size = (await handle.stat()).size;
    const lines: LogLine[] = [];
    let at = from;
    let pending: Buffer[] = [];
    let pendingStart = from;
    while (at < size && (lines.length === 0 || at - from < maxBytes)) {
      const length = Math.min(size - at, BLOCK_BYTES);
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await handle.read(buffer, 0, length, at);
      if (bytesRead === 0) break;
      let lineStart = 0;
      for (let i = 0; i < bytesRead; i++) {
        if (buffer[i] !== 0x0a) continue;
        const bytes = Buffer.concat([
          ...pending,
          buffer.subarray(lineStart, i),
        ]);
        const end = at + i + 1;
        lines.push({
          text: bytes.toString('utf8').replace(/\r$/, ''),
          start: pendingStart,
          end,
        });
        pending = [];
        pendingStart = end;
        lineStart = i + 1;
      }
      pending.push(Buffer.from(buffer.subarray(lineStart, bytesRead)));
      at += bytesRead;
    }
    return lines;
  } finally {
    await handle.close();
  }
};

/**
 * Where a log's last complete line ends.
 *
 * @param path - The log.
 * @returns The byte after its last newline; 0 without one, or without a log.
 */
export const endOfLog = async (path: string): Promise<number> => {
  let handle;
  try {
    handle = await open(path, 'r');
  } catch (error) {
    if (isFsError(error, 'ENOENT')) return 0;
    throw error;
  }
  try {
    let end = (await handle.stat()).size;
    while (end > 0) {
      const start = Math.max(0, end - BLOCK_BYTES);
      const buffer = Buffer.alloc(end - start);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, start);
      const at = buffer.subarray(0, bytesRead).lastIndexOf(0x0a);
      if (at !== -1) return start + at + 1;
      end = start;
    }
    return 0;
  } finally {
    await handle.close();
  }
};
