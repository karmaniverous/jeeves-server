/**
 * The file a block mutation changes (`fileMutationActions.ts`): read once, with the hash of its bytes, and rewritten through the write path (`util/replaceFile.ts`, Decision 103), so that the reply can say which version was changed and which was made. Callers hold the per-file lock. Reads and writes the file system.
 *
 * @packageDocumentation
 */

import fs from 'node:fs/promises';

import { NotFound } from '../../api/errors.js';
import { invalidateListing } from '../../services/listingDetails.js';
import { sha256Of } from '../../util/fileSha256.js';
import { replaceFile } from '../../util/replaceFile.js';

/** What a mutation wrote, and over what. */
export interface WrittenMutation {
  /** Bytes written. */
  size: number;
  /** Hex SHA-256 of the bytes written. */
  sha256: string;
  /** Hex SHA-256 of the bytes they replaced. */
  previousSha256: string;
}

/** A file read for a mutation. */
export interface MutatedFile {
  /** Its text. */
  text: string;
  /** Write its new text; its folder's cached listing details go stale. */
  write: (text: string) => Promise<WrittenMutation>;
}

/**
 * Read the file a mutation changes.
 *
 * @param filePath - The file (absolute; its real path, whose lock the
 *   caller holds).
 * @returns Its text, and how to replace it.
 * @throws `SERVER_NOT_FOUND` when it can't be read.
 */
export async function readForMutation(filePath: string): Promise<MutatedFile> {
  let found: Buffer;
  try {
    found = await fs.readFile(filePath);
  } catch {
    throw new NotFound('File not found');
  }
  return {
    text: found.toString('utf8'),
    write: async (text) => {
      const bytes = Buffer.from(text, 'utf8');
      await replaceFile(filePath, bytes);
      invalidateListing(filePath);
      return {
        size: bytes.length,
        sha256: sha256Of(bytes),
        previousSha256: sha256Of(found),
      };
    },
  };
}
