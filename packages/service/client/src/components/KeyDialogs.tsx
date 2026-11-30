/**
 * The key submenu's dialogs, rendered once at the app level (Decision 36): **Rotate share key** (today's `rotateKey`, confirmed) and **Revoke all sessions**. The key menu opens them through {@link KeyDialogsContext}, so closing the menu (or the account menu holding its collapsed copy) never closes a dialog.
 */
import { type ReactNode, useMemo, useState } from 'react';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RevokeSessionsDialog } from '@/components/RevokeSessionsDialog';
import { useAuthStatus } from '@/lib/AuthStatusContext';
import { type KeyDialog, KeyDialogsContext } from '@/lib/KeyDialogsContext';
import { ROTATE_SHARE_KEY_DESCRIPTION } from '@/lib/revokeSessions';

export function KeyDialogsProvider({ children }: { children: ReactNode }) {
  const { rotateKey } = useAuthStatus();
  const [openDialog, setOpenDialog] = useState<KeyDialog | null>(null);
  const value = useMemo(
    () => ({
      open: (dialog: KeyDialog) => {
        setOpenDialog(dialog);
      },
    }),
    [],
  );
  const openChange = (dialog: KeyDialog) => (open: boolean) => {
    setOpenDialog(open ? dialog : null);
  };

  return (
    <KeyDialogsContext.Provider value={value}>
      {children}
      <ConfirmDialog
        open={openDialog === 'rotateShareKey'}
        onOpenChange={openChange('rotateShareKey')}
        title="Rotate share key?"
        description={ROTATE_SHARE_KEY_DESCRIPTION}
        confirmLabel="Rotate share key"
        onConfirm={() => void rotateKey()}
      />
      <RevokeSessionsDialog
        open={openDialog === 'revokeSessions'}
        onOpenChange={openChange('revokeSessions')}
      />
    </KeyDialogsContext.Provider>
  );
}
