/**
 * A plain confirmation: a title, what will happen, Cancel and one button that confirms and closes. Built on {@link ActionDialog}, the frame of every dialog that asks before acting.
 */
import { ActionDialog } from '@/components/ActionDialog';
import {
  AlertDialogAction,
  AlertDialogDescription,
} from '@/components/ui/alert-dialog';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Continue',
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <ActionDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      actions={
        <AlertDialogAction onClick={onConfirm}>
          {confirmLabel}
        </AlertDialogAction>
      }
    >
      <AlertDialogDescription>{description}</AlertDialogDescription>
    </ActionDialog>
  );
}
