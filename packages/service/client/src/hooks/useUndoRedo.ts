/**
 * Undo and redo of a file's block edits: write the stored text back through the API, but only over the version the edit left, record the text it replaces on the other stack, reload. Refused, with the reason, when a change that the stored text doesn't have would be lost.
 */
import { useCallback, useRef, useState } from 'react';

import { getFileRaw } from '@/lib/fileRaw';
import { server } from '@/lib/server';
import { errorMessage, isConflict } from '@/lib/serverErrors';
import type { UndoStep } from '@/lib/undoState';
import { useUndo } from '@/lib/useUndo';

/** Why a step is refused whose edit was made over somebody else's change. */
const CHANGED_BEFORE =
  'This file had changed before your edit. Undoing the edit would remove that change too, so nothing was undone.';

/** Undo or redo: where its step is, and what to say when the file changed since. */
interface Direction {
  peek: (path: string) => UndoStep | undefined;
  confirm: (path: string, opposite: UndoStep) => void;
  changedSince: string;
}

/**
 * Undo/redo handlers for a file. Use it once on a page: it ignores a second
 * request while one is being written.
 *
 * @param reqPath - The file's browse path.
 * @param refetch - Reload the file.
 * @param onError - Show why nothing was written.
 * @returns The handlers, whether a write is in flight, and whether undo or
 *   redo is available.
 */
export function useUndoRedo(
  reqPath: string,
  refetch: () => Promise<void>,
  onError: (message: string) => void,
) {
  const { peekUndo, peekRedo, confirmUndo, confirmRedo, canUndo, canRedo } =
    useUndo();
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  const restore = useCallback(
    async ({ peek, confirm, changedSince }: Direction) => {
      const step = peek(reqPath);
      if (!step || busy.current) return;
      const { content, version, previous, result } = step;
      if (!version || !result || version !== previous) {
        onError(CHANGED_BEFORE);
        return;
      }
      busy.current = true;
      setSaving(true);
      try {
        // Read now: the page's own text can be older than the last write.
        const replaced = await getFileRaw(reqPath);
        if (replaced.content === undefined || replaced.sha256 !== result) {
          onError(changedSince);
        } else {
          const { sha256 } = await server.fileWrite({
            '*': reqPath,
            content,
            expectedSha256: result,
          });
          confirm(reqPath, {
            content: replaced.content,
            version: result,
            previous: result,
            result: sha256,
          });
        }
        await refetch();
      } catch (e: unknown) {
        if (isConflict(e)) {
          onError(changedSince);
          await refetch();
        } else onError(errorMessage(e));
      } finally {
        busy.current = false;
        setSaving(false);
      }
    },
    [reqPath, refetch, onError],
  );

  const onUndo = useCallback(() => {
    void restore({
      peek: peekUndo,
      confirm: confirmUndo,
      changedSince:
        'This file changed after the edit you want to undo, so nothing was undone.',
    });
  }, [restore, peekUndo, confirmUndo]);
  const onRedo = useCallback(() => {
    void restore({
      peek: peekRedo,
      confirm: confirmRedo,
      changedSince: 'This file changed after your undo, so nothing was redone.',
    });
  }, [restore, peekRedo, confirmRedo]);

  return {
    onUndo,
    onRedo,
    saving,
    canUndo: canUndo(reqPath),
    canRedo: canRedo(reqPath),
  };
}
