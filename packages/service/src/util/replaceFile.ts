/**
 * The server's one write path for a whole file (Decisions 94, 104, 107, 112, 114): the content goes into a temporary sibling beside the file's real path (`tempSibling.ts`), is flushed to disk, takes the old file's mode and is renamed over the file, so a failed or interrupted write leaves the previous content intact and a symlink keeps pointing at its target. Two entries: {@link replaceFile} for the file routes, which retries a rename another process refuses, and {@link replaceFileSync} for the server's own files, which does not. Neither takes a lock: callers hold the file's (`realFileLock.ts`). A link whose target is missing is itself replaced by the file (the file routes answer 404 first). Hard links to the file are broken; the owner (Linux), permissions set on the file itself and alternate data streams (Windows) are not copied. Writes the file system.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

import { realPathOfNearest } from '../auth/resolvedScope.js';
import { claimTempSibling } from './tempSibling.js';
import { sweepFolderSoon } from './tempSweep.js';

/** Bytes or UTF-8 text. */
type Content = Buffer | string;

/**
 * Waits between tries of a refused rename (ms): 5 retries over about one
 * second (Decision 107).
 */
export const RENAME_RETRY_DELAYS_MS: readonly number[] = [
  50, 100, 200, 300, 350,
];

/** Rename errors another process holding the file causes (Windows). */
const HELD = new Set(['EPERM', 'EBUSY']);

/** The permission bits of a mode. */
const PERMISSIONS = 0o7777;

/** Mode of a new file when there is no old one to take it from. */
const DEFAULT_MODE = 0o666;

/** Owner read and write only. */
const PRIVATE_MODE = 0o600;

/**
 * Rename `temp` over `target`, trying again while another process holds
 * the target.
 *
 * @param temp - The temporary file.
 * @param target - The file to replace.
 * @param delays - The waits between tries.
 * @throws The last error once the retries are used up; any other error at once.
 */
async function renameWithRetry(
  temp: string,
  target: string,
  delays: readonly number[],
): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await fsp.rename(temp, target);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? '';
      if (!HELD.has(code) || attempt >= delays.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }
}

/**
 * The mode a temporary sibling is created with: private when it replaces a
 * file, so no one else can open it before it gets that file's mode
 * (permissions are checked when a file is opened, not when it is read;
 * #364 re-review); the default for a new file.
 *
 * @param old - The file it replaces, if any.
 * @returns The mode to create it with.
 */
const createMode = (old: fs.Stats | null | undefined): number =>
  old ? PRIVATE_MODE : DEFAULT_MODE;

/**
 * Replace a file's content (or create the file) through a temporary
 * sibling and a rename. The caller holds the file's lock and has made its
 * checks; a file the server could not write in place (read-only) is
 * refused as before.
 *
 * @param filePath - The file. A link is followed: its target is replaced.
 * @param content - The new content (a string is written as UTF-8).
 * @param delays - The waits between tries of a refused rename.
 * @throws The file system error, with the old content intact and the
 *   temporary file removed.
 */
export async function replaceFile(
  filePath: string,
  content: Content,
  delays: readonly number[] = RENAME_RETRY_DELAYS_MS,
): Promise<void> {
  const target = realPathOfNearest(path.resolve(filePath));
  const old = await fsp.stat(target).catch(() => null);
  if (old) await fsp.access(target, fs.constants.W_OK);
  const temp = claimTempSibling(target);
  try {
    const handle = await fsp.open(temp.path, 'wx', createMode(old));
    try {
      // The old mode first, so a private file is never readable by
      // others while its new content sits beside it (#361 review).
      if (old) await handle.chmod(old.mode & PERMISSIONS);
      await handle.writeFile(content);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await renameWithRetry(temp.path, target, delays);
  } catch (error) {
    await fsp.rm(temp.path, { force: true }).catch(() => undefined);
    throw error;
  } finally {
    temp.release();
  }
  void sweepFolderSoon(path.dirname(target));
}

/**
 * {@link replaceFile} for the server's own files (the event log's purge,
 * the queue cursor, the config, the diagram registry, the export and
 * diagram caches), whose callers are
 * synchronous: the same temporary name, flush and cleanup, without the
 * retry (nothing else opens those files, and blocking the event loop for a
 * second is worse than failing). The file's folder is created when missing.
 *
 * @param filePath - The file. A link is followed.
 * @param content - The new content (a string is written as UTF-8).
 * @throws The file system error, with the old content intact and the
 *   temporary file removed.
 */
export function replaceFileSync(filePath: string, content: Content): void {
  fs.mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true });
  const target = realPathOfNearest(path.resolve(filePath));
  const old = fs.statSync(target, { throwIfNoEntry: false });
  const temp = claimTempSibling(target);
  try {
    const fd = fs.openSync(temp.path, 'wx', createMode(old));
    try {
      if (old) fs.fchmodSync(fd, old.mode & PERMISSIONS);
      fs.writeFileSync(fd, content);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temp.path, target);
  } catch (error) {
    try {
      fs.rmSync(temp.path, { force: true });
    } catch {
      // The folder can't hold files (ENOTDIR): nothing was written.
    }
    throw error;
  } finally {
    temp.release();
  }
  void sweepFolderSoon(path.dirname(target));
}
