/**
 * Checks of the file a whole-file write replaces (Decision 78), shared by `fileWrite`, upload replace and replace links: that it exists and is a file, and that it still holds the version the caller names. Run under the file's lock where they guard a write. Reads the file system.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';
import fs from 'node:fs';

import { Conflict, NotAFile, NotFound } from '../../api/errors.js';

/** What to say when the path is missing, or not a file. */
export interface FileMessages {
  /** `SERVER_NOT_FOUND`'s message. */
  notFound: string;
  /** `SERVER_NOT_A_FILE`'s message. */
  notAFile: string;
}

/**
 * Require an existing file.
 *
 * @param real - Its path.
 * @param messages - The messages.
 * @throws `SERVER_NOT_FOUND` (404) or `SERVER_NOT_A_FILE` (400).
 */
export async function requireExistingFile(
  real: string,
  messages: FileMessages,
): Promise<void> {
  const stat = await fs.promises.stat(real).catch(() => null);
  if (!stat) throw new NotFound(messages.notFound);
  if (!stat.isFile()) throw new NotAFile(messages.notAFile);
}

/**
 * The hex SHA-256 of a file's bytes, read as a stream: a file of any size
 * is hashed in bounded memory (#364 review).
 *
 * @param real - Its path.
 * @returns The lowercase digest.
 */
export async function sha256OfFile(real: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(real))
    hash.update(chunk as Buffer);
  return hash.digest('hex');
}

/**
 * Require the file to hold the version a hash names.
 *
 * @param real - Its path.
 * @param sha - The hash (any case).
 * @param conflict - `SERVER_CONFLICT`'s message.
 * @throws `SERVER_CONFLICT` (409) when it holds another.
 */
export async function requireVersion(
  real: string,
  sha: string,
  conflict: string,
): Promise<void> {
  if ((await sha256OfFile(real)) !== sha.toLowerCase())
    throw new Conflict(conflict);
}
