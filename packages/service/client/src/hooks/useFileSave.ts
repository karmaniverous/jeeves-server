/**
 * Saving the file editor's text: only over the version it opened (or last wrote itself), so a change somebody else made meanwhile is never overwritten, whatever the page has read since. Saves asked for while one is in flight wait their turn. Writes through the API.
 */
import { useCallback, useRef } from 'react';

import { server } from '@/lib/server';
import { isConflict } from '@/lib/serverErrors';

/** What the hook needs of the page. */
interface FileSaveOptions {
  /** The file's browse path. */
  reqPath: string;
  /** `sha256` of the text the page shows; undefined when it wasn't told. */
  sha256: string | undefined;
  /** Opens or closes the editor. */
  setEditing: (editing: boolean) => void;
  /** The text was written: show it. */
  onWritten: (content: string, sha256: string | undefined) => void;
  /** Reads the file again. */
  refetch: () => Promise<void>;
}

/** One opening of the editor: the version its next save replaces. */
interface EditSession {
  sha256: string | undefined;
}

/**
 * Save handler for a file, and the editor's opener, which notes the version.
 *
 * @param options - The page's file and state.
 * @returns `setEditing` and `handleSave`. A save resolves to a warning when
 *   the text was written but isn't in effect (the editor then stays open),
 *   and rejects, with what to do, when nothing was written.
 */
export function useFileSave({
  reqPath,
  sha256,
  setEditing,
  onWritten,
  refetch,
}: FileSaveOptions) {
  const session = useRef<EditSession>({ sha256: undefined });
  const lastSave = useRef<Promise<unknown>>(Promise.resolve());

  const openEditor = useCallback(
    (editing: boolean) => {
      if (editing) session.current = { sha256 };
      setEditing(editing);
    },
    [sha256, setEditing],
  );

  const save = async (
    content: string,
    opened: EditSession,
  ): Promise<string | undefined> => {
    let written;
    try {
      written = await server.fileWrite({
        '*': reqPath,
        content,
        ...(opened.sha256 ? { expectedSha256: opened.sha256 } : {}),
      });
    } catch (e: unknown) {
      if (!isConflict(e)) throw e;
      // Cancelling and editing again then opens the new text.
      void refetch();
      throw new Error(
        'the file changed since you opened it, or another write holds it. Copy your text, cancel, and edit the new version.',
        { cause: e },
      );
    }
    opened.sha256 = written.sha256;
    onWritten(content, written.sha256);
    if (written.config)
      return `Saved, but the server can't load this config and keeps its earlier settings: ${written.config.error}`;
    setEditing(false);
    await refetch();
    return undefined;
  };

  const handleSave = (content: string): Promise<string | undefined> => {
    const opened = session.current;
    const run = lastSave.current.then(() => save(content, opened));
    lastSave.current = run.catch(() => undefined);
    return run;
  };

  return { setEditing: openEditor, handleSave };
}
