/**
 * New file and New folder in a folder listing's toolbar (Decision 39; next-file-operations.md, Web UI): each asks for a name, checks it by the server's rule (core's `entryNameProblem`) and creates the entry with `fileCreate` (empty) or `directoryCreate`, which never overwrite; a taken name shows the server's 409 message and offers a free one. `onCreated` reports the new entry's browse path. Insiders only (the caller decides). Calls the API.
 */
import { entryNameProblem } from '@karmaniverous/jeeves-server-core/catalog';
import { isServerError } from '@karmaniverous/jeeves-server-sdk';
import { FilePlus, FolderPlus } from 'lucide-react';
import { useState } from 'react';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { firstFreeName } from '@/lib/freeName';
import { joinPath } from '@/lib/pathOperations';
import { server } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

/** What the toolbar creates. */
type NewKind = 'file' | 'folder';

const LABELS: Record<NewKind, string> = {
  file: 'New file',
  folder: 'New folder',
};

interface NewEntryButtonsProps {
  /** The folder's browse path (no leading slash). */
  folder: string;
  onCreated: (kind: NewKind, path: string) => void;
}

export function NewEntryButtons({ folder, onCreated }: NewEntryButtonsProps) {
  const [kind, setKind] = useState<NewKind | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<string | null>(null);

  const close = () => {
    setKind(null);
    setName('');
    setError(null);
    setSuggestion(null);
  };

  const create = async (what: NewKind) => {
    const trimmed = name.trim();
    // The server's rule, so `sub/x.md` is refused here, not created in
    // `sub` (#351 finding 13); the server checks again.
    const problem = entryNameProblem(trimmed);
    if (problem) {
      setError(`Name ${JSON.stringify(trimmed)} ${problem}`);
      setSuggestion(null);
      return;
    }
    const path = joinPath(folder, trimmed);
    setBusy(true);
    setError(null);
    setSuggestion(null);
    try {
      if (what === 'file') await server.fileCreate({ '*': path });
      else await server.directoryCreate({ '*': path });
      close();
      onCreated(what, path);
    } catch (e) {
      setError(errorMessage(e, 'Creating it failed.'));
      if (isServerError(e) && e.status === 409)
        setSuggestion(await firstFreeName(folder, trimmed));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      {(['file', 'folder'] as const).map((k) => (
        <Button
          key={k}
          variant="outline"
          size="sm"
          onClick={() => {
            setKind(k);
          }}
        >
          {k === 'file' ? (
            <FilePlus className="h-4 w-4 mr-1" />
          ) : (
            <FolderPlus className="h-4 w-4 mr-1" />
          )}
          {LABELS[k]}
        </Button>
      ))}
      <AlertDialog
        open={kind !== null}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>{kind && LABELS[kind]}</AlertDialogTitle>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (kind) void create(kind);
            }}
          >
            <label className="text-sm space-y-1 block">
              <span>Name</span>
              <Input
                aria-label="Name"
                value={name}
                autoComplete="off"
                autoFocus
                onChange={(e) => {
                  setName(e.target.value);
                  setSuggestion(null);
                }}
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-red-500 mt-2">
                {error}
              </p>
            )}
            {suggestion && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => {
                  setName(suggestion);
                  setSuggestion(null);
                }}
              >
                Use “{suggestion}”
              </Button>
            )}
            <div className="flex justify-end gap-2 mt-3">
              <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
              <Button type="submit" disabled={busy || !name.trim()}>
                Create
              </Button>
            </div>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
