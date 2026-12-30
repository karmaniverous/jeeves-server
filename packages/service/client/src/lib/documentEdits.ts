/**
 * What a rendered document needs of its page to be edited in place: blocks, checkboxes, undo and redo. Types only.
 */
export interface DocumentEdits {
  /** Undo the last block edit. */
  onUndo: () => void;
  /** Redo what was undone last. */
  onRedo: () => void;
  /** Show why something wasn't saved. */
  onError: (message: string) => void;
  /**
   * Read the file again. After a saved checkbox, with the version it left:
   * then only the raw text, unless the file changed since.
   */
  refetch: (ticked?: string) => Promise<void>;
}
