/**
 * A folder listing's filters (Decision 40): a name filter above the list (the browser's own find sees only loaded rows), applied once typing pauses, and a type filter offering folders, files and each extension the folder holds.
 */
import { useEffect, useState } from 'react';

import { Input } from '@/components/ui/input';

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
      <select
        aria-label="Filter by type"
        value={type}
        onChange={(e) => {
          onChange({ name: draft, type: e.target.value });
        }}
        className="h-8 rounded-md border border-border bg-background px-2 text-sm"
      >
        <option value="">All types</option>
        <option value="folders">Folders</option>
        <option value="files">Files</option>
        {options.map((ext) => (
          <option key={ext} value={ext}>
            {ext.replace(/^\./u, '').toUpperCase()}
          </option>
        ))}
      </select>
    </div>
  );
}
