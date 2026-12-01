/**
 * The dialog of Delete, Copy, Move and Rename (Decision 44; next-file-operations.md, Web UI): the new name and, for Copy and Move, the destination folder; then the server's `dryRun` preview with what the operation does (what goes, share links that break, re-indexing, a cross-drive copy); then the operation itself, sent with `userConfirmed: true` only after the user confirms. A name taken (409) offers a free one. Delete opens straight on its preview.
 */
import { useEffect, useRef, useState } from 'react';

import { FolderPicker } from '@/components/FolderPicker';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  type OperationTarget,
  usePathOperation,
} from '@/hooks/usePathOperation';
import {
  joinPath,
  nameOf,
  OPERATION_LABELS,
  operationConsequences,
  parentOf,
  type PathOperation,
} from '@/lib/pathOperations';

interface PathOperationDialogProps {
  operation: PathOperation;
  /** The entry's browse path (no leading slash). */
  source: string;
  /** Called when the dialog closes; `done` holds the entry's new path. */
  onClose: (done?: { target: string }) => void;
}

export function PathOperationDialog({
  operation,
  source,
  onClose,
}: PathOperationDialogProps) {
  const label = OPERATION_LABELS[operation];
  const [target, setTarget] = useState<OperationTarget>({
    folder: parentOf(source),
    name: nameOf(source),
  });
  const op = usePathOperation(operation, source);
  const { review } = op;
  const needsName = operation !== 'delete';
  const needsFolder = operation === 'copy' || operation === 'move';

  // Delete has nothing to choose: it opens on its preview, once.
  const reviewed = useRef(false);
  useEffect(() => {
    if (operation !== 'delete' || reviewed.current) return;
    reviewed.current = true;
    void review(target);
  }, [operation, review, target]);

  const change = (next: Partial<OperationTarget>) => {
    setTarget((t) => ({ ...t, ...next }));
    op.reset();
  };

  const confirm = async () => {
    const done = await op.confirm();
    if (done) onClose({ target: joinPath(done.folder, done.name) });
  };

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogTitle>
          {label} {nameOf(source)}
        </AlertDialogTitle>
        {needsFolder && (
          <FolderPicker
            value={target.folder}
            onChange={(folder) => {
              change({ folder });
            }}
          />
        )}
        {needsName && (
          <label className="text-sm space-y-1 block">
            <span>Name</span>
            <Input
              aria-label="Name"
              value={target.name}
              autoComplete="off"
              onChange={(e) => {
                change({ name: e.target.value });
              }}
            />
          </label>
        )}
        <AlertDialogDescription asChild>
          {op.preview ? (
            <ul aria-label="What happens" className="list-disc pl-5 space-y-1">
              {operationConsequences(operation, op.preview).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              {op.busy ? 'Checking…' : `Review the ${operation} first.`}
            </p>
          )}
        </AlertDialogDescription>
        {op.error && (
          <p role="alert" className="text-sm text-red-500">
            {op.error}
          </p>
        )}
        {op.suggestion && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              change({ name: op.suggestion ?? target.name });
            }}
          >
            Use “{op.suggestion}”
          </Button>
        )}
        <div className="flex justify-end gap-2 mt-2">
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          {op.preview ? (
            <Button disabled={op.busy} onClick={() => void confirm()}>
              {label}
            </Button>
          ) : (
            <Button
              disabled={
                op.busy ||
                (needsName && !target.name) ||
                (needsFolder && !target.folder)
              }
              onClick={() => void review(target)}
            >
              Review
            </Button>
          )}
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
