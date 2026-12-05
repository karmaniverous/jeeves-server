/**
 * The frame every dialog that asks before acting shares: a title, the body, why the last attempt failed (an alert), what to do about it, then Cancel and the dialog's own buttons. {@link ConfirmDialog} is the plain case; dialogs with inputs, previews or a running request pass their own body and buttons. With `onSubmit` the body and buttons are one form, so Enter confirms.
 */
import type { ReactNode } from 'react';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

/** Props of {@link ActionDialog}. */
interface ActionDialogProps {
  /** Whether the dialog shows. */
  open: boolean;
  /** Called when the dialog asks to open or close (Cancel, Escape). */
  onOpenChange: (open: boolean) => void;
  /** The dialog's title. */
  title: ReactNode;
  /** The body: a description, inputs, a preview. */
  children?: ReactNode;
  /** Why the last attempt failed, if it did. */
  error?: string | null;
  /** What to do about the error (e.g. a suggested name), below it. */
  hint?: ReactNode;
  /** The dialog's own buttons, after Cancel. */
  actions: ReactNode;
  /** Cancel's label. */
  cancelLabel?: string;
  /** Cancel can't be pressed (a request is running). */
  cancelDisabled?: boolean;
  /** Makes the body and buttons a form with this submit handler. */
  onSubmit?: () => void;
}

/** A dialog that asks before acting. */
export function ActionDialog({
  open,
  onOpenChange,
  title,
  children,
  error,
  hint,
  actions,
  cancelLabel = 'Cancel',
  cancelDisabled,
  onSubmit,
}: ActionDialogProps) {
  const body = (
    <>
      {children}
      {error && (
        <p role="alert" className="text-sm text-red-500">
          {error}
        </p>
      )}
      {hint}
      <div className="flex justify-end gap-2 mt-2">
        <AlertDialogCancel type="button" disabled={cancelDisabled}>
          {cancelLabel}
        </AlertDialogCancel>
        {actions}
      </div>
    </>
  );

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        {onSubmit ? (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              onSubmit();
            }}
          >
            {body}
          </form>
        ) : (
          body
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
