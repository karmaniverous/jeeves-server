/**
 * New file and New folder in a folder listing's toolbar (Decision 39; next-file-operations.md, Web UI), as icon buttons like a row's, or on a very narrow screen as one three-dots menu: each asks for a name, checks it by the server's rule (core's `entryNameProblem`) and creates the entry with `fileCreate` (empty) or `directoryCreate`, which never overwrite; a taken name shows the server's 409 message and offers a free one. `onCreated` reports the new entry's browse path. Insiders only (the caller decides). Calls the API.
 */
import { entryNameProblem } from '@karmaniverous/jeeves-server-core/catalog';
import { isServerError } from '@karmaniverous/jeeves-server-sdk';
import { FilePlus, FolderPlus, MoreVertical } from 'lucide-react';
import { useState } from 'react';

import { ActionDialog } from '@/components/ActionDialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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

const ICONS = { file: FilePlus, folder: FolderPlus } as const;

const KINDS = ['file', 'folder'] as const;

/** The look of a toolbar icon button (a listing row's, at the filter's height). */
const ICON_BUTTON = 'h-8 w-8 text-muted-foreground hover:text-foreground';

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
    <div className="flex shrink-0 items-center">
      {/* Below 400px wide the two buttons give way to one menu. */}
      <div className="hidden items-center gap-0.5 min-[400px]:flex">
        {KINDS.map((k) => {
          const Icon = ICONS[k];
          return (
            <Button
              key={k}
              variant="ghost"
              size="icon"
              title={LABELS[k]}
              aria-label={LABELS[k]}
              className={ICON_BUTTON}
              onClick={() => {
                setKind(k);
              }}
            >
              <Icon className="h-4 w-4" />
            </Button>
          );
        })}
      </div>
      <div className="min-[400px]:hidden">
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              title="New"
              aria-label="New"
              className={ICON_BUTTON}
            >
              <MoreVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {KINDS.map((k) => {
              const Icon = ICONS[k];
              return (
                <DropdownMenuItem
                  key={k}
                  onSelect={() => {
                    setKind(k);
                  }}
                >
                  <Icon className="h-4 w-4 mr-2" />
                  {LABELS[k]}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <ActionDialog
        open={kind !== null}
        onOpenChange={(open) => {
          if (!open) close();
        }}
        title={kind && LABELS[kind]}
        error={error}
        hint={
          suggestion && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-self-start"
              onClick={() => {
                setName(suggestion);
                setSuggestion(null);
              }}
            >
              Use “{suggestion}”
            </Button>
          )
        }
        actions={
          <Button type="submit" disabled={busy || !name.trim()}>
            Create
          </Button>
        }
        onSubmit={() => {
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
      </ActionDialog>
    </div>
  );
}
