/**
 * The header's key submenu (Decision 36): **Rotate share key** and **Revoke all sessions**, each opening its dialog ({@link KeyDialogsProvider}). In the header it is the key button; in the account menu (narrow screens) a nested dropdown item.
 */
import { KeyRound, LogOut } from 'lucide-react';

import { ActionDropdown } from '@/components/ActionDropdown';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { type KeyDialog, useKeyDialogs } from '@/lib/KeyDialogsContext';

interface KeyMenuProps {
  variant: 'header' | 'menuItem';
  /** Age of the share key, shown on Rotate share key. */
  keyAge?: string | null;
  /** Called after an item is chosen (closes the account menu). */
  onSelect?: () => void;
}

export function KeyMenu({ variant, keyAge, onSelect }: KeyMenuProps) {
  const { open } = useKeyDialogs();
  const choose = (dialog: KeyDialog) => () => {
    onSelect?.();
    open(dialog);
  };

  return (
    <ActionDropdown
      icon={KeyRound}
      label="Keys and sessions"
      title="Keys and sessions"
      variant={variant}
      contentClass="w-56"
      // Non-modal: a dialog opened while a modal menu still blocks the page
      // would restore that block when it closes, leaving the page
      // unclickable.
      modal={false}
    >
      <DropdownMenuItem
        onSelect={choose('rotateShareKey')}
        className="cursor-pointer gap-2"
      >
        <KeyRound className="h-4 w-4" />
        Rotate share key{keyAge ? ` (${keyAge})` : ''}
      </DropdownMenuItem>
      <DropdownMenuItem
        onSelect={choose('revokeSessions')}
        className="cursor-pointer gap-2"
      >
        <LogOut className="h-4 w-4" />
        Revoke all sessions
      </DropdownMenuItem>
    </ActionDropdown>
  );
}
