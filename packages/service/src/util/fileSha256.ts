/**
 * The hex SHA-256 of a file's bytes (Decision 78): what `fileContent` returns as `sha256`, what `fileWrite` compares `expectedSha256` with, and what `fileWrite`, `fileCreate` answer for the bytes they wrote. Reads the file system (`readText`).
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';
import fs from 'node:fs';

/**
 * The hex SHA-256 of some bytes.
 *
 * @param bytes - The bytes (a string is hashed as UTF-8).
 * @returns The lowercase hex digest.
 */
export const sha256Of = (bytes: Buffer | string): string =>
  crypto.createHash('sha256').update(bytes).digest('hex');

/**
 * A text file's content and the hash of the bytes it was read from, in one
 * read, so the two always agree.
 *
 * @param fsPath - The file.
 * @returns Its UTF-8 text and the SHA-256 of its bytes.
 */
export function readText(fsPath: string): { content: string; sha256: string } {
  const bytes = fs.readFileSync(fsPath);
  return { content: bytes.toString('utf8'), sha256: sha256Of(bytes) };
}
