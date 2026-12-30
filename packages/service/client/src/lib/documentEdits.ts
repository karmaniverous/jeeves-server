/**
 * What a rendered document needs of its page to be edited in place: blocks, checkboxes, undo and redo.
 */
import type { SavedVersions, Ticks } from '@/hooks/useArticle';

import { type ClickQueue, createClickQueue } from './clickQueue';

/** The saved ticks of a document's checkboxes, and what a click does to them. */
export interface DocumentTicks {
  /** Boxes that were saved since the article was read, by index. */
  saved: Ticks | undefined;
  /** The clicks without an answer. */
  queue: ClickQueue;
  /** A click was saved. */
  add: (index: number, checked: boolean, versions: SavedVersions) => void;
  /** A click wasn't saved: show the boxes again as they are saved. */
  fail: () => void;
  /** Every click is answered: read what is saved. */
  settle: () => Promise<void>;
}

/** What a page gives a document that can be edited in place. */
export interface DocumentEdits {
  /** Undo the last block edit. */
  onUndo: () => void;
  /** Redo what was undone last. */
  onRedo: () => void;
  /** Show why something wasn't saved. */
  onError: (message: string) => void;
  /** Read the file again. */
  refetch: () => Promise<void>;
  /** Its checkboxes. */
  ticks: DocumentTicks;
}

const nothing = () => undefined;

/** A document that isn't edited: its content is fixed. */
export const NO_EDITS: DocumentEdits = {
  onUndo: nothing,
  onRedo: nothing,
  onError: nothing,
  refetch: () => Promise.resolve(),
  ticks: {
    saved: undefined,
    queue: createClickQueue(),
    add: nothing,
    fail: nothing,
    settle: () => Promise.resolve(),
  },
};
