/**
 * The Revoke all sessions dialog (Decision 36; next-sessions.md): ends the insider's sessions and rotates their MCP key, keeping this browser signed in. Unscoped insiders also choose **Just for me** (the default) or **All insiders**, which needs the instance's host name typed as confirmation. The server enforces both rules; the choice is hidden from scoped insiders only as presentation.
 */
import { useState } from 'react';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuthStatus } from '@/lib/AuthStatusContext';
import { MCP_PAGE_PATH } from '@/lib/mcpPagePath';
import {
  canRevoke,
  type RevokeTarget,
  revokeConsequences,
  revokeSuccessMessage,
} from '@/lib/revokeSessions';
import { server } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

interface RevokeSessionsDialogProps {
  open: boolean;
  /** Called when the dialog closes (cancelled or done). */
  onClose: () => void;
  /** The instance's host name (the browser's, by default). */
  host?: string;
}

const TARGETS: { value: RevokeTarget; label: string }[] = [
  { value: 'self', label: 'Just for me' },
  { value: 'all', label: 'All insiders' },
];

export function RevokeSessionsDialog({
  open,
  onClose,
  host = window.location.hostname,
}: RevokeSessionsDialogProps) {
  const { isAdmin } = useAuthStatus();
  const [target, setTarget] = useState<RevokeTarget>('self');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** What was revoked, once it is done: the success message shows. */
  const [done, setDone] = useState<RevokeTarget | null>(null);

  // Every opening starts from the default.
  const close = () => {
    setTarget('self');
    setTyped('');
    setError(null);
    setDone(null);
    onClose();
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await server.revokeSessions(
        target === 'all' ? { target, confirmHost: typed } : { target },
      );
      setDone(target);
    } catch (err) {
      setError(errorMessage(err, 'Revoking sessions failed.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={close}>
      <AlertDialogContent>
        {done ? (
          <>
            <AlertDialogTitle>Sessions revoked</AlertDialogTitle>
            <AlertDialogDescription role="status">
              {revokeSuccessMessage(done)}
            </AlertDialogDescription>
            <div className="flex justify-end gap-2 mt-2">
              <AlertDialogCancel>Close</AlertDialogCancel>
              <Button
                onClick={() => {
                  // Outside the router: a full load of the MCP page.
                  window.location.assign(`/${MCP_PAGE_PATH}`);
                }}
              >
                Open the MCP page
              </Button>
            </div>
          </>
        ) : (
          <>
            <AlertDialogTitle>Revoke all sessions?</AlertDialogTitle>
            {isAdmin && (
              <div role="radiogroup" className="flex gap-4 text-sm">
                {TARGETS.map((t) => (
                  <label key={t.value} className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      name="revoke-target"
                      value={t.value}
                      checked={target === t.value}
                      onChange={() => {
                        setTarget(t.value);
                      }}
                    />
                    {t.label}
                  </label>
                ))}
              </div>
            )}
            <AlertDialogDescription asChild>
              <ul className="list-disc pl-5 space-y-1">
                {revokeConsequences(target).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </AlertDialogDescription>
            {target === 'all' && (
              <label className="text-sm space-y-1 block">
                <span>
                  Type <strong>{host}</strong> to confirm.
                </span>
                <Input
                  aria-label="Host name"
                  value={typed}
                  autoComplete="off"
                  onChange={(e) => {
                    setTyped(e.target.value);
                  }}
                />
              </label>
            )}
            {error && (
              <p role="alert" className="text-sm text-red-500">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2 mt-2">
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <Button
                disabled={busy || !canRevoke(target, typed, host)}
                onClick={() => void confirm()}
              >
                Revoke sessions
              </Button>
            </div>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
