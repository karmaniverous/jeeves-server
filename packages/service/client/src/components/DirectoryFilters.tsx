/**
 * A folder listing's filters (Decision 40): a name filter above the list (the browser's own find sees only loaded rows), applied once typing pauses, and a type filter (the search filters' dropdown) offering folders, files and each extension the folder holds; choosing the chosen type again clears it.
 */
import { useEffect, useState } from 'react';

import { SearchableSelect } from '@/components/search/SearchableSelect';
import { Input } from '@/components/ui/input';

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
  KIND_LABELS[type] ?? type.replace(/^\./u, '').toUpperCase();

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
}

export function DirectoryFilters({
  name,
  type,
  extensions,
  onChange,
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
    <div className="flex flex-wrap items-center gap-2 mb-3">
      <Input
        type="search"
        aria-label="Filter by name"
        placeholder="Filter by name"
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
        }}
        className="h-8 max-w-xs"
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
      />
    </div>
  );
}
