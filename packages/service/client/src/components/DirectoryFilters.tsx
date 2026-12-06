/**
 * A folder listing's filters (Decision 40), one group that never wraps: a name filter (the browser's own find sees only loaded rows), applied once typing pauses; a type filter (the search filters' dropdown, button only) that says the chosen type (`All Types`, folders, files or an extension the folder holds); and a button that clears both. What the caller puts after them (the item count) sits beside the button, or on a line of its own when the row is too narrow.
 */
import { FilterX } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

import { SearchableSelect } from '@/components/search/SearchableSelect';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/** What the type filter says when it filters nothing. */
const ALL_TYPES = 'All Types';

/** What the two kinds of entry are called in the type filter. */
const KIND_LABELS: Readonly<Record<string, string>> = {
  folders: 'Folders',
  files: 'Files',
};

/**
 * What a type filter value is called: `Folders`, `Files`, or an extension
 * in capitals (`.md` is `MD`).
 *
 * @param type - `folders`, `files` or an extension.
 * @returns Its label.
 */
const typeLabel = (type: string): string =>
  KIND_LABELS[type] ?? type.replace(/^[.]/u, '').toUpperCase();

/** How long typing must pause before the name filter applies (ms). */
export const NAME_FILTER_DELAY_MS = 300;

interface DirectoryFiltersProps {
  /** The name filter in effect. */
  name: string;
  /** The type filter in effect (`''`: all). */
  type: string;
  /** Extensions the folder holds. */
  extensions: string[];
  /** Apply new filters. */
  onChange: (filters: { name: string; type: string }) => void;
  /** Shown after the clear button (the item count). */
  children?: ReactNode;
}

export function DirectoryFilters({
  name,
  type,
  extensions,
  onChange,
  children,
}: DirectoryFiltersProps) {
  const [draft, setDraft] = useState(name);

  // The URL changed under us (Back, a link): show its filter.
  const [applied, setApplied] = useState(name);
  if (applied !== name) {
    setApplied(name);
    setDraft(name);
  }

  useEffect(() => {
    if (draft === name) return;
    const timer = setTimeout(() => {
      onChange({ name: draft, type });
    }, NAME_FILTER_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [draft, name, onChange, type]);

  // A type filter the folder no longer holds stays selectable.
  const options =
    type && !['files', 'folders', ...extensions].includes(type)
      ? [...extensions, type]
      : extensions;

  const types = ['folders', 'files', ...options];

  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
      {/* The controls never wrap: alone on their line they shrink instead. */}
      <div className="flex min-w-0 items-center gap-1">
        <Input
          type="search"
          aria-label="Filter by name"
          placeholder="Filter by name"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
          }}
          className="h-8 w-64 min-w-0 shrink px-2"
        />
        <SearchableSelect
          label="Type"
          values={types.map(typeLabel)}
          selected={new Set(type ? [typeLabel(type)] : [])}
          onToggle={(label) => {
            const chosen = types.find((t) => typeLabel(t) === label) ?? '';
            onChange({ name: draft, type: chosen === type ? '' : chosen });
          }}
          multi={false}
          allLabel={ALL_TYPES}
          onClear={() => {
            onChange({ name: draft, type: '' });
          }}
          bare
          triggerClassName="h-8 w-[5.5rem] min-w-0 justify-between rounded-md"
          menuClassName="w-44"
        />
        <Button
          variant="ghost"
          size="icon"
          title="Clear filters"
          aria-label="Clear filters"
          disabled={!draft && !type}
          className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
          onClick={() => {
            setDraft('');
            onChange({ name: '', type: '' });
          }}
        >
          <FilterX className="h-4 w-4" />
        </Button>
      </div>
      {children}
    </div>
  );
}
