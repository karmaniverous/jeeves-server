/**
 * Saves a file's edited text: only over the version the editor opened (or last wrote), so a change somebody else made meanwhile is never overwritten. Writes through the API.
 */
import { server } from './server';
import { isConflict } from './serverErrors';

/** A save that was written. */
export interface SavedFile {
  /** `sha256` of what was written: the version the next save replaces. */
  version: string | undefined;
  /** Why it isn't in effect, when it isn't. */
  warning?: string;
}

/**
 * Write a file's text.
 *
 * @param reqPath - The file's browse path.
 * @param content - Its new text.
 * @param version - `sha256` of the text that was edited; undefined when the
 *   server didn't tell it.
 * @returns What was written.
 * @throws When nothing was written, with what to do after a conflict.
 */
export async function saveFile(
  reqPath: string,
  content: string,
  version: string | undefined,
): Promise<SavedFile> {
  try {
    const { sha256, config } = await server.fileWrite({
      '*': reqPath,
      content,
      ...(version ? { expectedSha256: version } : {}),
    });
    return {
      version: sha256,
      ...(config
        ? {
            warning: `Saved, but the server can't load this config and keeps its earlier settings: ${config.error}`,
          }
        : {}),
    };
  } catch (e: unknown) {
    if (!isConflict(e)) throw e;
    throw new Error(
      'the file changed since you opened it, or another write holds it. Copy your text, cancel, and edit the new version.',
      { cause: e },
    );
  }
}
