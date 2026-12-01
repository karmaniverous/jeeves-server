/**
 * The key submenu's dialogs (Decision 36): opened from the header's key menu or its collapsed account-menu copy, and rendered once at the app level, so a dialog outlives the menu that opened it.
 */
import { createContext, useContext } from 'react';

/** Which key dialog is open. */
export type KeyDialog = 'rotateShareKey' | 'revokeSessions';

/** Opens a key dialog. */
export interface KeyDialogsState {
  open: (dialog: KeyDialog) => void;
}

export const KeyDialogsContext = createContext<KeyDialogsState>({
  open: () => undefined,
});

/** The key dialogs' opener. */
export function useKeyDialogs(): KeyDialogsState {
  return useContext(KeyDialogsContext);
}
