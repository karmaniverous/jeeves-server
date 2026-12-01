/**
 * The first free name in a folder after a 409 (next-file-operations.md, No overwrite): tries "name (copy)", "name (2)", … in order and takes the first the server reports missing (`linkInfo`). Calls the API.
 */
import { freeNameCandidates, joinPath } from './pathOperations';
import { server } from './server';

/**
 * The first name in a folder the server reports free.
 *
 * @param folder - The folder's browse path (no leading slash).
 * @param name - The taken name.
 * @returns A free name, or null when none of the candidates is (or the
 *   check fails).
 */
export async function firstFreeName(
  folder: string,
  name: string,
): Promise<string | null> {
  try {
    for (const candidate of freeNameCandidates(name)) {
      const info = await server.linkInfo({ '*': joinPath(folder, candidate) });
      if (!info.exists) return candidate;
    }
  } catch {
    // No suggestion when the check can't be made.
  }
  return null;
}
