/**
 * `fileContent` with `startLine`, `lineCount` or `find` (Decisions 101, 111, 115): part of a text file's source, never rendered, with the sha256 of the whole file so the reply can go straight into `fileEdit`. A ranged read answers those lines (`maxBytes` then limits the lines, not the file); `find` answers the matching lines and no `content`. The file is read and hashed whole, within `files.textMaxMb`. Reads the file system.
 *
 * @packageDocumentation
 */

import path from 'node:path';

import type {
  fileContentReadingQuerySchema,
  fileContentResponseSchema,
} from '@karmaniverous/jeeves-server-core';
import type { z } from 'zod';

import { TooLarge } from '../../api/errors.js';
import { isNativeMarkdown } from '../../services/markdownDocument.js';
import { PLANTUML_EXTS } from '../../util/fileDetection.js';
import { readText } from '../../util/fileSha256.js';
import {
  findInLines,
  type FindResult,
  type LineWindow,
  readLines,
} from './fileContentLines.js';
import { requireWholeText } from './fileContentReading.js';

/** `fileContent`'s reading fields, parsed. */
type ReadingQuery = z.infer<typeof fileContentReadingQuerySchema>;

/** The `type` a source reply carries, as a `raw` read of the file does. */
type SourceType = Extract<
  z.infer<typeof fileContentResponseSchema>['type'],
  'markdown' | 'mermaid' | 'plantuml' | 'svg' | 'text'
>;

/** A partial read's fields, beside those every `fileContent` reply has. */
export type PartialRead = { type: SourceType; sha256: string } & (
  (LineWindow & { content: string }) | FindResult
);

/**
 * Whether a query asks for part of a file.
 *
 * @param query - The request's query.
 * @returns True with `startLine`, `lineCount` or `find`.
 */
export const isPartialRead = (query: ReadingQuery): boolean =>
  query.startLine !== undefined ||
  query.lineCount !== undefined ||
  query.find !== undefined;

/** The source type of a text file, by its name. */
function sourceTypeOf(resolved: string): SourceType {
  const ext = path.extname(resolved).toLowerCase();
  if (isNativeMarkdown(resolved)) return 'markdown';
  if (ext === '.mmd') return 'mermaid';
  if (PLANTUML_EXTS.includes(ext)) return 'plantuml';
  return ext === '.svg' ? 'svg' : 'text';
}

/**
 * Refuse a range of lines over `maxBytes`, saying what would fit.
 *
 * @param name - The file's name.
 * @param range - The lines read.
 * @param maxBytes - The limit.
 * @throws `SERVER_TOO_LARGE` (413).
 */
function requireRangeFits(
  name: string,
  range: LineWindow & { content: string },
  maxBytes: number,
): void {
  const bytes = Buffer.byteLength(range.content, 'utf8');
  if (bytes <= maxBytes) return;
  const limit = `over maxBytes (${String(maxBytes)})`;
  throw new TooLarge(
    range.lineStart === range.lineEnd
      ? `Line ${String(range.lineStart)} of ${name} is ${String(bytes)} bytes, ${limit}, and a line can't be read in pieces: use downloadLink to get the file`
      : `Lines ${String(range.lineStart)}-${String(range.lineEnd)} of ${name} are ${String(bytes)} bytes, ${limit}: ask for fewer lines with lineCount, or use downloadLink to get the file`,
  );
}

/**
 * Read part of a text file.
 *
 * @param resolved - The file.
 * @param size - Its size in bytes.
 * @param query - The request's query (`find` wins over a plain range, and
 *   then `startLine` and `lineCount` say which lines are searched).
 * @returns The reply's own fields.
 * @throws `SERVER_UNSUPPORTED_MEDIA` (415) for a file that isn't text,
 *   `SERVER_TOO_LARGE` (413) over `files.textMaxMb` or for a range over
 *   `maxBytes`, `SERVER_INVALID_REQUEST` (400) for a `startLine` past the
 *   end.
 */
export function partialRead(
  resolved: string,
  size: number,
  query: ReadingQuery,
): PartialRead {
  requireWholeText(resolved, size);
  const { content, sha256 } = readText(resolved);
  const type = sourceTypeOf(resolved);
  if (query.find !== undefined)
    return { type, sha256, ...findInLines(content, query.find, query) };
  const range = readLines(content, query);
  if (query.maxBytes !== undefined)
    requireRangeFits(path.basename(resolved), range, query.maxBytes);
  return { type, sha256, ...range };
}
