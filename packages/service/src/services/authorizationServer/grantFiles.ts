/**
 * The grant files on disk (spec 3.19 §6.6, Decision 131): `<grantDir>/<grant id>.json`, one per grant, read at startup and written through the server's write path (`replaceFile`: a temporary sibling renamed over the file). Takes no lock: the grant store holds the file's lock around each write or delete. Reads and writes the file system.
 *
 * @packageDocumentation
 */

import fsp from 'node:fs/promises';
import path from 'node:path';

import { type Grant, grantSchema } from '@karmaniverous/jeeves-server-core';

import { replaceFile } from '../../util/replaceFile.js';

/** What a grant file is named: the grant id and `.json`. */
const GRANT_FILE = /^([A-Za-z0-9_-]{22})\.json$/;

/** Mode of a grant folder the server creates: its owner only. */
const GRANT_DIR_MODE = 0o700;

/**
 * The path of a grant's file.
 *
 * @param grantDir - The grant folder.
 * @param id - The grant id (22 base64url characters, so it never leaves the folder).
 * @returns The file's path.
 */
export const grantFilePath = (grantDir: string, id: string): string =>
  path.join(path.resolve(grantDir), `${id}.json`);

/**
 * Read every grant file of a folder. A folder that doesn't exist yet holds
 * none; a file that doesn't parse as a grant, or whose id isn't its name,
 * is skipped and reported, never fatal.
 *
 * @param grantDir - The grant folder.
 * @param onSkip - Told of each file skipped, with why.
 * @returns The grants.
 */
export async function readGrantFiles(
  grantDir: string,
  onSkip: (file: string, reason: string) => void,
): Promise<Grant[]> {
  const dir = path.resolve(grantDir);
  const names = await fsp.readdir(dir).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  });
  const grants: Grant[] = [];
  for (const name of names) {
    const id = GRANT_FILE.exec(name)?.[1];
    if (id === undefined) continue;
    const file = path.join(dir, name);
    try {
      const parsed = grantSchema.safeParse(
        JSON.parse(await fsp.readFile(file, 'utf8')),
      );
      if (!parsed.success) onSkip(file, 'not a grant');
      else if (parsed.data.id !== id) onSkip(file, 'id is not the file name');
      else grants.push(parsed.data);
    } catch (error) {
      onSkip(file, error instanceof Error ? error.message : String(error));
    }
  }
  return grants;
}

/**
 * Write a grant's file (the caller holds its lock), creating the folder,
 * private to the server's user, when it doesn't exist.
 *
 * @param grantDir - The grant folder.
 * @param grant - The grant.
 */
export async function writeGrantFile(
  grantDir: string,
  grant: Grant,
): Promise<void> {
  await fsp.mkdir(path.resolve(grantDir), {
    recursive: true,
    mode: GRANT_DIR_MODE,
  });
  await replaceFile(
    grantFilePath(grantDir, grant.id),
    `${JSON.stringify(grant, null, 2)}\n`,
  );
}

/**
 * Delete a grant's file (the caller holds its lock); one already gone is
 * not an error.
 *
 * @param grantDir - The grant folder.
 * @param id - The grant id.
 */
export async function deleteGrantFile(
  grantDir: string,
  id: string,
): Promise<void> {
  await fsp.rm(grantFilePath(grantDir, id), { force: true });
}
