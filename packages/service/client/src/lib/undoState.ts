import { createContext } from 'react';

/** A file's text and its version, both from the same reply. */
export interface SourceText {
  content: string;
  /** `sha256` of the file that held the text. */
  sha256?: string;
}

/** A text an undo or a redo brings back, and the versions that say whether it still may. */
export interface UndoStep {
  /** The text. */
  content: string;
  /** The version that held it. */
  version: string | undefined;
  /** The version that was changed: another one than `version` when somebody else's change was already in the file. */
  previous: string | undefined;
  /** The version that the change left: the only one the text may replace. */
  result: string | undefined;
}

export interface UndoState {
  pushUndo: (filePath: string, step: UndoStep) => void;
  peekUndo: (filePath: string) => UndoStep | undefined;
  peekRedo: (filePath: string) => UndoStep | undefined;
  /** Drop the undo step that was written, and record the one that redoes it. */
  confirmUndo: (filePath: string, redoStep: UndoStep) => void;
  /** Drop the redo step that was written, and record the one that undoes it. */
  confirmRedo: (filePath: string, undoStep: UndoStep) => void;
  canUndo: (filePath: string) => boolean;
  canRedo: (filePath: string) => boolean;
  /** Incremented on every stack mutation to trigger consumer re-renders. */
  version: number;
}

export const UndoContext = createContext<UndoState | null>(null);

/**
 * The undo step of a block edit.
 *
 * @param source - The text the edit was made on.
 * @param reply - What `fileMutate` answered.
 * @returns The step.
 */
export function editStep(
  source: SourceText,
  reply: { previousSha256?: string; sha256?: string },
): UndoStep {
  return {
    content: source.content,
    version: source.sha256,
    previous: reply.previousSha256,
    result: reply.sha256,
  };
}
