/**
 * The state every confirmation dialog that runs a request shares (the MCP key's Rotate, Connected apps' Disconnect): what it was opened for, whether this opening tried the action (only then does the action's error belong in it; a reopened dialog starts clean), and no closing while the request runs, so its outcome stays in the opening that asked for it. Confirming closes the dialog once the action succeeds and keeps it open when it fails.
 */
import { useState } from 'react';

/** The dialog's state and its controls. */
export interface ConfirmDialog<T> {
  /** What the dialog was opened for, or null while it is closed. */
  target: T | null;
  /** This opening tried the action. */
  tried: boolean;
  /** Open the dialog for a target. */
  open: (target: T) => void;
  /** `onOpenChange` for the dialog: closing is refused while busy. */
  onOpenChange: (open: boolean) => void;
  /** Run the action; the dialog closes once it resolves `true`. */
  confirm: (action: () => Promise<boolean>) => Promise<void>;
}

/**
 * A confirmation dialog's state.
 *
 * @param busy - A request is running.
 * @returns The state and its controls.
 */
export function useConfirmDialog<T>(busy: boolean): ConfirmDialog<T> {
  const [target, setTarget] = useState<T | null>(null);
  const [tried, setTried] = useState(false);

  const open = (next: T) => {
    setTarget(next);
    setTried(false);
  };

  const onOpenChange = (isOpen: boolean) => {
    if (isOpen || busy) return;
    setTarget(null);
    setTried(false);
  };

  const confirm = async (action: () => Promise<boolean>) => {
    setTried(true);
    if (await action()) setTarget(null);
  };

  return { target, tried, open, onOpenChange, confirm };
}
