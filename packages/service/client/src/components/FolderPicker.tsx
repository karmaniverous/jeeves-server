/**
 * The folder picker of Copy and Move (next-file-operations.md, Web UI): opens on a folder, lists its subfolders (the server's listing, so only folders within the caller's scopes appear), goes up a level or to the roots, and reports the folder shown as the choice. Calls the API.
 */
import { ArrowUp, FolderOpen } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Loading } from '@/components/Loading';
import { Button } from '@/components/ui/button';
import { parentOf } from '@/lib/pathOperations';
import { server } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

/** Most subfolders one view lists. */
const FOLDER_LIMIT = 500;

interface FolderPickerProps {
  /** The folder shown and chosen (no leading slash; `''`: the roots). */
  value: string;
  onChange: (folder: string) => void;
}

/** A row the picker lists: its label and the folder it opens. */
interface PickerRow {
  label: string;
  path: string;
}

/** A folder's rows as loaded, or why they could not be. */
interface Loaded {
  folder: string;
  rows: PickerRow[];
  error: string | null;
}

/**
 * The folders to list under `folder`: the roots for `''`, else its
 * subfolders.
 *
 * @param folder - The folder.
 * @returns Its rows.
 */
async function rowsOf(folder: string): Promise<PickerRow[]> {
  if (!folder) {
    const drives = await server.drives();
    return drives.map((d) => ({ label: d.label, path: d.letter }));
  }
  const listing = await server.browse({
    '*': folder,
    type: 'folders',
    limit: FOLDER_LIMIT,
  });
  if (!('entries' in listing)) return [];
  return listing.entries.map((e) => ({
    label: e.name,
    path: `${folder}/${e.name}`,
  }));
}

export function FolderPicker({ value, onChange }: FolderPickerProps) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    let current = true;
    rowsOf(value).then(
      (rows) => {
        if (current) setLoaded({ folder: value, rows, error: null });
      },
      (e: unknown) => {
        if (current)
          setLoaded({ folder: value, rows: [], error: errorMessage(e) });
      },
    );
    return () => {
      current = false;
    };
  }, [value]);

  // Until the folder shown has loaded, nothing of the last one is listed.
  const shown = loaded?.folder === value ? loaded : null;
  const rows = shown?.rows ?? [];
  const error = shown?.error ?? null;

  return (
    <div className="border border-border rounded-md text-sm">
      <div className="flex items-center gap-2 px-2 py-1.5 border-b border-border">
        <Button
          variant="ghost"
          size="sm"
          aria-label="Up one folder"
          disabled={!value}
          onClick={() => {
            onChange(parentOf(value));
          }}
        >
          <ArrowUp className="h-4 w-4" />
        </Button>
        <span aria-label="Destination folder" className="truncate">
          {value ? `/${value}` : 'Roots'}
        </span>
      </div>
      <ul aria-label="Folders" className="max-h-48 overflow-y-auto">
        {rows.map((row) => (
          <li key={row.path}>
            <button
              type="button"
              className="w-full text-left px-3 py-1.5 hover:bg-accent flex items-center gap-2"
              onClick={() => {
                onChange(row.path);
              }}
            >
              {value ? (
                <FolderOpen className="h-4 w-4 text-yellow-500 shrink-0" />
              ) : (
                <span className="shrink-0">💾</span>
              )}
              <span className="truncate text-blue-500">{row.label}</span>
            </button>
          </li>
        ))}
        {rows.length === 0 && !error && (
          <li className="px-3 py-1.5 text-muted-foreground">
            {shown ? 'No folders' : <Loading />}
          </li>
        )}
      </ul>
      {error && (
        <p role="alert" className="px-3 py-1.5 text-red-500">
          {error}
        </p>
      )}
    </div>
  );
}
