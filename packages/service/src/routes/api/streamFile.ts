/**
 * `streamFile`: a built file (a plugin zip, the jeeves-tools package file) sent as a download, streamed because it may be large. Reads the file system.
 *
 * @packageDocumentation
 */

import fs from 'node:fs/promises';

import { NotFound } from '../../api/errors.js';
import { ok } from '../../api/handlerTypes.js';

/**
 * Sends a file as an attachment.
 *
 * @param file - Where it is.
 * @param name - The name to save it under.
 * @param missing - The message when it is gone.
 * @param headers - Its content type and caching.
 * @returns The reply, streaming the file.
 * @throws `SERVER_NOT_FOUND` (404) when it was deleted since it was found; any
 *   other failure is a server fault (500, logged).
 */
export async function streamFile(
  file: string,
  name: string,
  missing: string,
  headers: Record<string, string>,
) {
  // Opened before replying, so a pruned build is a 404 and no broken stream.
  const handle = await fs.open(file).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      throw new NotFound(missing);
    throw error;
  });
  let size: number;
  try {
    ({ size } = await handle.stat());
  } catch (error) {
    await handle.close();
    throw error;
  }
  return ok(handle.createReadStream(), {
    ...headers,
    'content-length': String(size),
    'content-disposition': `attachment; filename="${name}"`,
  });
}
