/**
 * The sweep of temporary files a crash left behind (Decisions 112, 114): in one folder, remove every temporary sibling (`.<name>.jeeves-tmp-<id>`, a file or a copy's folder) whose modification time is more than an hour old and that no running write or copy of this process owns. A write sweeps its folder at most once an hour per process ({@link sweepFolderSoon}); at startup the server sweeps the folders of its own files, where the temporary names of earlier versions count too ({@link sweepServerFolders}). Orphans in folders nothing writes to stay hidden and unindexed. Never throws. Writes the file system.
 *
 * @packageDocumentation
 */

import fsp from 'node:fs/promises';
import path from 'node:path';

import { pathKey } from './pathKey.js';
import { isClaimedTemp, isTempSiblingName } from './tempSibling.js';

/** How old a temporary file must be to count as orphaned, and how often a folder is swept (ms). */
export const SWEEP_AGE_MS = 60 * 60 * 1000;

/** When each folder was last swept after a write (ms), by path key. */
const sweptAt = new Map<string, number>();

/** Which names in a folder are temporary files, beyond the current name. */
type NameTest = (name: string) => boolean;

/**
 * Remove a folder's orphaned temporary files.
 *
 * @param folder - The folder.
 * @param now - The current time (ms).
 * @param alsoTemp - Names of earlier versions' temporary files, removed
 *   alike when they are regular files.
 * @returns The paths removed.
 */
export async function sweepFolder(
  folder: string,
  now: number = Date.now(),
  alsoTemp: NameTest = () => false,
): Promise<string[]> {
  const names = await fsp.readdir(folder).catch(() => [] as string[]);
  const removed: string[] = [];
  for (const name of names) {
    if (!isTempSiblingName(name) && !alsoTemp(name)) continue;
    const entry = path.join(folder, name);
    if (isClaimedTemp(entry)) continue;
    try {
      const stat = await fsp.lstat(entry);
      if (now - stat.mtimeMs <= SWEEP_AGE_MS) continue;
      // An earlier version's temporary was always a file: a folder or a
      // link of that name is someone else's.
      if (!isTempSiblingName(name) && !stat.isFile()) continue;
      await fsp.rm(entry, { recursive: true, force: true });
      removed.push(entry);
    } catch {
      // Gone already, or held: a later sweep tries again.
    }
  }
  return removed;
}

/**
 * Sweep a folder a write just touched, unless this process swept it within
 * the hour. Returns at once; the sweep runs after the caller.
 *
 * @param folder - The folder written to.
 * @param now - The current time (ms).
 * @returns The sweep, for tests; null when the folder was swept recently.
 */
export function sweepFolderSoon(
  folder: string,
  now: number = Date.now(),
): Promise<string[]> | null {
  const key = pathKey(folder);
  if (now - (sweptAt.get(key) ?? -Infinity) < SWEEP_AGE_MS) return null;
  sweptAt.set(key, now);
  return sweepFolder(folder, now);
}

/** A hex run, as earlier versions' temporary names carry. */
const HEX = '[0-9a-f]+';

/** A file name, escaped for a regular expression. */
const literal = (name: string): string =>
  name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * What earlier versions named a file's temporary files: `.<name>.<hex>.tmp`
 * (`util/atomicWrite.ts`, through 3.17).
 *
 * @param filePath - The file.
 * @returns A test of names in its folder.
 */
export function oldTempNameOf(filePath: string): NameTest {
  const pattern = new RegExp(
    `^\\.${literal(path.basename(filePath))}\\.${HEX}\\.tmp$`,
  );
  return (name) => pattern.test(name);
}

/** The server's own files and folders, as {@link sweepServerFolders} needs them. */
export interface ServerFiles {
  /** Files written through the write path: the config, the event log, the queue cursor. */
  files: readonly string[];
  /** Folders of files written through it, each with what earlier versions named its temporary files (none for a folder new since). */
  folders: readonly { folder: string; oldTemp?: RegExp }[];
}

/**
 * The startup sweep: the folders of the server's own files, old temporary
 * names included.
 *
 * @param own - The server's files and folders.
 * @param now - The current time (ms).
 * @returns The paths removed.
 */
export async function sweepServerFolders(
  own: ServerFiles,
  now: number = Date.now(),
): Promise<string[]> {
  const removed: string[] = [];
  for (const file of own.files)
    removed.push(
      ...(await sweepFolder(path.dirname(file), now, oldTempNameOf(file))),
    );
  for (const { folder, oldTemp } of own.folders)
    removed.push(
      ...(await sweepFolder(
        folder,
        now,
        (name) => oldTemp?.test(name) ?? false,
      )),
    );
  return removed;
}
