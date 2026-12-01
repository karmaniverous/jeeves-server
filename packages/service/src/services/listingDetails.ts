/**
 * Size and modification time of every entry of a folder, for listings sorted by size or modified (Decision 40), kept per folder for `browse.sortCacheSeconds` and dropped when a file operation touches the folder ({@link invalidateListing}). Names always come from a fresh `readdir`; only the details of names already looked up are reused, so new entries appear at once. Reads the file system.
 *
 * @packageDocumentation
 */

import type fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

/** An entry's details: size (files only) and modification time. */
export interface EntryDetails {
  /** Size in bytes; null for folders and unreadable entries. */
  size: number | null;
  /** Modification time (ms since the epoch); null when unreadable. */
  mtimeMs: number | null;
}

/** One folder's cached details. */
interface CachedFolder {
  /** When the entry stops being used (ms since the epoch). */
  expires: number;
  /** Details by entry name. */
  details: Map<string, EntryDetails>;
}

/** Most folders kept at once; the oldest is dropped first. */
const MAX_FOLDERS = 64;

/** Cached details by folder key. */
const folders = new Map<string, CachedFolder>();

/**
 * The cache key of a folder: its resolved path, lower-cased on Windows
 * (where two spellings name one folder).
 */
export const folderKey = (dir: string): string => {
  const resolved = path.resolve(dir);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
};

/** Look up one entry's details. */
async function lookUp(dir: string, entry: fs.Dirent): Promise<EntryDetails> {
  try {
    const stats = await fsp.stat(path.join(dir, entry.name));
    return {
      size: entry.isDirectory() ? null : stats.size,
      mtimeMs: stats.mtimeMs,
    };
  } catch {
    return { size: null, mtimeMs: null };
  }
}

/**
 * The details of `entries` of folder `dir`, from the cache where fresh.
 *
 * @param dir - The folder's file system path.
 * @param entries - Its entries to describe.
 * @param ttlSeconds - How long looked-up details stay usable.
 * @param now - The current time (ms).
 * @returns Details by entry name.
 */
export async function folderDetails(
  dir: string,
  entries: readonly fs.Dirent[],
  ttlSeconds: number,
  now = Date.now(),
): Promise<Map<string, EntryDetails>> {
  const key = folderKey(dir);
  let cached = folders.get(key);
  if (!cached || cached.expires <= now) {
    cached = { expires: now + ttlSeconds * 1000, details: new Map() };
    folders.delete(key);
    folders.set(key, cached);
    if (folders.size > MAX_FOLDERS)
      folders.delete(folders.keys().next().value as string);
  }
  const { details } = cached;
  await Promise.all(
    entries
      .filter((entry) => !details.has(entry.name))
      .map(async (entry) => {
        details.set(entry.name, await lookUp(dir, entry));
      }),
  );
  return details;
}

/**
 * Drop the cached details a change to `fsPath` makes stale: those of the
 * folder holding it and, when it is a folder, its own.
 *
 * @param fsPath - The file system path a file operation changed.
 */
export function invalidateListing(fsPath: string): void {
  folders.delete(folderKey(path.dirname(fsPath)));
  folders.delete(folderKey(fsPath));
}
